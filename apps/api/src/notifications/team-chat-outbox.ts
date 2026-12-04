import { and, asc, eq, gt, inArray, isNull, lt, lte, sql } from 'drizzle-orm'
import { NOTIFICATION_RETENTION_DAYS } from '@detailing-admin/shared/notifications'
import { isDbReady } from '../boot.js'
import type { Tx } from '../db/audit.js'
import { getDb } from '../db/client.js'
import { teamChat, teamChatMessages, type TeamChatMessageRow } from '../db/schema.js'
import { baseLogger } from '../log.js'
import { escapeHtml, sendTelegramMessage } from '../telegram.js'
import type { TeamChatText } from './events.js'
import { getTeamChat, migrateTeamChat, unlinkTeamChatIf } from './team-chat.js'

// Доставка в общий чат устроена как у личных каналов (deliver.ts): строка outbox пишется
// в транзакции события, отправка идет после коммита мимо HTTP-ответа, недосланное
// подбирает sweeper. Отправки идут строго по очереди: в одну группу сообщения должны
// приходить в порядке событий и не чаще лимита Telegram.

function render(msg: TeamChatText): string {
  return [`<b>${escapeHtml(msg.title)}</b>`, ...msg.lines.map(escapeHtml)].join('\n')
}

/** Пишет сообщение в точке сохранения: сбой не откатывает саму запись. Без подключенной
 * группы ничего не пишет — после подключения старые события не досылаются. */
export async function insertTeamChatMessage(
  tx: Tx,
  build: () => TeamChatText | null,
): Promise<TeamChatMessageRow[]> {
  try {
    return await tx.transaction(async (sp) => {
      const [chat] = await sp.select({ id: teamChat.id }).from(teamChat).limit(1)
      if (!chat) return []
      const msg = build()
      if (!msg) return []
      return sp
        .insert(teamChatMessages)
        .values({ text: render(msg) })
        .returning()
    })
  } catch {
    // Без err.message: ошибка драйвера несет текст запроса с параметрами.
    baseLogger.warn(
      { event: 'team_chat.insert_failed' },
      'Team chat message insert failed — action saved without it',
    )
    return []
  }
}

// Telegram пускает в группу около 20 сообщений в минуту.
let gapMs = 3000
let lastSentAt = 0
// После 429 до этого момента строки не занимаются, их подберет sweeper.
let pausedUntil = 0
let queue: Promise<void> = Promise.resolve()

const DEFAULT_RETRY_AFTER_S = 30

/** Только для тестов. */
export function _resetTeamChatDeliveryForTest(gap = 0): void {
  gapMs = gap
  lastSentAt = 0
  pausedUntil = 0
  queue = Promise.resolve()
}

async function release(ids: number[]): Promise<void> {
  if (ids.length === 0) return
  try {
    await getDb()
      .update(teamChatMessages)
      .set({ claimedAt: null })
      .where(inArray(teamChatMessages.id, ids))
  } catch {
    baseLogger.warn(
      { event: 'team_chat.release_failed', count: ids.length },
      'Failed to return team chat messages to the outbox',
    )
  }
}

// Окно то же, что у sweeper'а личных каналов (deliver.ts): о давно прошедшем событии
// сообщать поздно.
const MAX_AGE_MINUTES = 15
const BATCH = 100

async function claim(id: number): Promise<TeamChatMessageRow | null> {
  const [row] = await getDb()
    .update(teamChatMessages)
    .set({ claimedAt: sql`now()` })
    .where(and(eq(teamChatMessages.id, id), isNull(teamChatMessages.claimedAt)))
    .returning()
  return row ?? null
}

/** Шлет все незанятые строки до upTo включительно, от старых к новым: если раньше
 * Telegram не принял более старое событие, оно уйдет первым, а не после свежего. Строка
 * занимается прямо перед отправкой, поэтому остановка процесса посреди пачки оставляет
 * хвост незанятым — его подберет sweeper. */
async function send(upTo: number): Promise<void> {
  if (Date.now() < pausedUntil) return
  const chat = await getTeamChat()
  if (!chat) return
  let chatId = chat.chatId
  const pending = await getDb()
    .select({ id: teamChatMessages.id })
    .from(teamChatMessages)
    .where(
      and(
        isNull(teamChatMessages.claimedAt),
        lte(teamChatMessages.id, upTo),
        gt(teamChatMessages.createdAt, sql`now() - make_interval(mins => ${MAX_AGE_MINUTES})`),
      ),
    )
    .orderBy(asc(teamChatMessages.id))
    .limit(BATCH)
  for (const { id } of pending) {
    const wait = lastSentAt + gapMs - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    const row = await claim(id)
    if (!row) continue
    let res = await sendTelegramMessage(chatId, row.text)
    lastSentAt = Date.now()
    // Группа стала супергруппой: переносим привязку на новый id и повторяем один раз.
    if (res.status === 400 && res.migrateToChatId) {
      const to = res.migrateToChatId
      try {
        await migrateTeamChat(chatId, to)
        // false и от уже сделанной poller'ом миграции, и от отключения или смены группы
        // за время отправки: решает то, что привязано сейчас.
        if ((await getTeamChat())?.chatId !== to) return
      } catch {
        await release([row.id])
        throw new Error('team chat migration failed')
      }
      baseLogger.info({ event: 'team_chat.migrated' }, 'Team chat moved to supergroup')
      chatId = to
      await new Promise((r) => setTimeout(r, gapMs))
      res = await sendTelegramMessage(chatId, row.text)
      lastSentAt = Date.now()
    }
    // В логах только статус: текст несет машину и услугу, chat id — адрес группы.
    baseLogger.info(
      { event: 'team_chat.delivery', status: res.status ?? 'error' },
      'Team chat delivery attempt',
    )
    // Ответа нет, перегрузка или сбой Telegram: сообщение не принято. Пауза и для 5xx,
    // иначе следующее событие ушло бы раньше этого.
    if (res.status === undefined || res.status === 429 || res.status >= 500) {
      const seconds = (res.status === 429 && res.retryAfter) || DEFAULT_RETRY_AFTER_S
      pausedUntil = Math.max(pausedUntil, Date.now() + seconds * 1000)
      await release([row.id])
      return
    }
    // 403 — бота выгнали из группы: отвязываем, иначе каждое событие уходило бы в пустоту.
    // Неотправленное удаляется вместе с привязкой.
    if (res.status === 403) {
      if (await unlinkTeamChatIf(chatId)) {
        baseLogger.info({ event: 'team_chat.unlinked_forbidden' }, 'Team chat unlinked after 403')
      }
      return
    }
    // 400 — окончательный ответ по этой строке, идем дальше.
  }
}

/** Fire-and-forget после коммита; никогда не бросает. */
export function deliverTeamChatMessages(rows: readonly TeamChatMessageRow[]): void {
  if (rows.length === 0) return
  const upTo = Math.max(...rows.map((r) => r.id))
  queue = queue
    .then(() => send(upTo))
    .catch(() => {
      baseLogger.warn({ event: 'team_chat.delivery_failed' }, 'Team chat delivery failed')
    })
}

/** Для SIGTERM: дать очереди до `timeoutMs`, но не держать остановку дольше. */
export async function drainTeamChat(timeoutMs: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    queue,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    }),
  ])
  clearTimeout(timer)
}

// Моложе 10 секунд не трогаем: эти строки только что закоммичены, их шлет собственный
// вызов deliverTeamChatMessages.
const SWEEP_MIN_AGE_SECONDS = 10
const SWEEP_INTERVAL_MS = 60_000

export async function sweepTeamChat(): Promise<void> {
  if (!isDbReady()) return
  try {
    const rows = await getDb()
      .select()
      .from(teamChatMessages)
      .where(
        and(
          isNull(teamChatMessages.claimedAt),
          gt(teamChatMessages.createdAt, sql`now() - make_interval(mins => ${MAX_AGE_MINUTES})`),
          lt(
            teamChatMessages.createdAt,
            sql`now() - make_interval(secs => ${SWEEP_MIN_AGE_SECONDS})`,
          ),
        ),
      )
      .orderBy(asc(teamChatMessages.id))
      .limit(BATCH)
    deliverTeamChatMessages(rows)
  } catch {
    baseLogger.warn({ event: 'team_chat.sweep_failed' }, 'Team chat sweep failed')
  }
}

/** Из main.ts после serve(); unref, чтобы таймер не держал процесс. */
export function startTeamChatSweeper(): ReturnType<typeof setInterval> {
  void sweepTeamChat()
  const timer = setInterval(() => void sweepTeamChat(), SWEEP_INTERVAL_MS)
  timer.unref()
  return timer
}

export async function deleteOldTeamChatMessages(): Promise<number> {
  const deleted = await getDb()
    .delete(teamChatMessages)
    .where(
      lt(
        teamChatMessages.createdAt,
        sql`now() - make_interval(days => ${NOTIFICATION_RETENTION_DAYS})`,
      ),
    )
    .returning({ id: teamChatMessages.id })
  return deleted.length
}
