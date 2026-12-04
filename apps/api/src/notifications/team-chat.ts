import { and, eq, gt, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import { getDb } from '../db/client.js'
import { teamChat, teamChatLinkTokens, teamChatMessages, users } from '../db/schema.js'
import { baseLogger } from '../log.js'
import { callTelegramApi, sendTelegramMessage } from '../telegram.js'
import { TELEGRAM_LINK_TTL_MINUTES, hashLinkToken, newLinkToken } from './telegram-link.js'

// Общий чат студии: одна группа на всех, подключает ее админ ссылкой ?startgroup=<token>.

interface TeamChat {
  chatId: string
  title: string
  linkedAt: Date
  linkedByName: string
}

/** Новый одноразовый токен; прежние токены этого аккаунта гасятся, как у личной ссылки. */
export async function createTeamChatLinkToken(userId: string): Promise<string> {
  const token = newLinkToken()
  await getDb().transaction(async (tx) => {
    await tx.delete(teamChatLinkTokens).where(eq(teamChatLinkTokens.userId, userId))
    await tx.insert(teamChatLinkTokens).values({
      tokenHash: hashLinkToken(token),
      userId,
      expiresAt: sql`now() + make_interval(mins => ${TELEGRAM_LINK_TTL_MINUTES})`,
    })
  })
  return token
}

type TeamChatLinkResult =
  // previousChatId — группа, которую эта привязка вытеснила.
  | { result: 'linked'; previousChatId: string | null }
  | { result: 'already_linked' | 'expired' | 'not_admin' }

/** /start <token> в группе. Токен гасится условным UPDATE … RETURNING, как в
 * linkChatByToken: из двух доставок одного апдейта группу привязывает одна. */
export async function linkTeamChatByToken(
  token: string,
  chatId: string,
  title: string,
): Promise<TeamChatLinkResult> {
  const tokenHash = hashLinkToken(token)
  try {
    return await linkInTransaction(tokenHash, chatId, title)
  } catch (err) {
    // Откат вернул токен: повтор того же апдейта снова ответит «только администратор».
    if (err instanceof NotAdminError) return { result: 'not_admin' }
    throw err
  }
}

class NotAdminError extends Error {}

function linkInTransaction(
  tokenHash: string,
  chatId: string,
  title: string,
): Promise<TeamChatLinkResult> {
  return getDb().transaction(async (tx) => {
    // На пустой team_chat FOR UPDATE ничего не блокирует: две одновременные привязки
    // прочитали бы previous = null, и вытесненная группа осталась бы без прощания.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('team_chat'))`)
    const [consumed] = await tx
      .update(teamChatLinkTokens)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(teamChatLinkTokens.tokenHash, tokenHash),
          isNull(teamChatLinkTokens.usedAt),
          gt(teamChatLinkTokens.expiresAt, sql`now()`),
        ),
      )
      .returning({ userId: teamChatLinkTokens.userId })
    if (!consumed) {
      // Повторная доставка апдейта — успех, только если эта группа и сейчас подключена.
      const [same] = await tx
        .select({ id: teamChat.id })
        .from(teamChatLinkTokens)
        .innerJoin(teamChat, eq(teamChat.chatId, chatId))
        .where(
          and(eq(teamChatLinkTokens.tokenHash, tokenHash), isNotNull(teamChatLinkTokens.usedAt)),
        )
        .limit(1)
      return { result: same ? 'already_linked' : 'expired' }
    }
    const [author] = await tx
      .select({
        role: users.role,
        login: users.login,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(users)
      .where(eq(users.id, consumed.userId))
    // Ссылка живет 10 минут, и за это время у аккаунта могли снять роль админа.
    if (author?.role !== 'admin') throw new NotAdminError()
    const linkedByName =
      [author.firstName, author.lastName].filter(Boolean).join(' ') || author.login
    const [previous] = await tx.select({ chatId: teamChat.chatId }).from(teamChat)
    // Неотправленное писалось для прежней группы: в новую его не досылаем.
    if (previous && previous.chatId !== chatId) await dropUnsent(tx)
    await tx
      .insert(teamChat)
      .values({ chatId, title, linkedByName })
      .onConflictDoUpdate({
        target: teamChat.id,
        set: { chatId, title, linkedByName, linkedAt: sql`now()` },
      })
    return {
      result: 'linked',
      previousChatId: previous && previous.chatId !== chatId ? previous.chatId : null,
    }
  })
}

export async function getTeamChat(): Promise<TeamChat | null> {
  const [row] = await getDb()
    .select({
      chatId: teamChat.chatId,
      title: teamChat.title,
      linkedAt: teamChat.linkedAt,
      linkedByName: teamChat.linkedByName,
    })
    .from(teamChat)
    .limit(1)
  return row ?? null
}

type Writer = Pick<Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0], 'delete'>

async function dropUnsent(tx: Writer): Promise<void> {
  await tx.delete(teamChatMessages).where(isNull(teamChatMessages.claimedAt))
}

/** Возвращает chat id отключенной группы; null — подключенной не было. Неотправленное
 * удаляется вместе с группой: подключенная позже не должна получить старые события. */
export async function unlinkTeamChat(): Promise<string | null> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.delete(teamChat).returning({ chatId: teamChat.chatId })
    await dropUnsent(tx)
    return row?.chatId ?? null
  })
}

/** Бота убрали из группы или Telegram ответил 403: отвязываем, но только ту же группу —
 * пока шла отправка, админ мог уже подключить другую. true — группа была отвязана. */
export async function unlinkTeamChatIf(chatId: string): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .delete(teamChat)
      .where(eq(teamChat.chatId, chatId))
      .returning({ chatId: teamChat.chatId })
    if (row) await dropUnsent(tx)
    return row !== undefined
  })
}

/** Группа стала супергруппой и получила новый id. Telegram сообщает об этом и сервисным
 * сообщением, и ответом 400 на отправку — обновляем только если привязана старая. */
export async function migrateTeamChat(fromChatId: string, toChatId: string): Promise<boolean> {
  const rows = await getDb()
    .update(teamChat)
    .set({ chatId: toChatId })
    .where(eq(teamChat.chatId, fromChatId))
    .returning({ chatId: teamChat.chatId })
  return rows.length > 0
}

export async function deleteExpiredTeamChatLinkTokens(): Promise<number> {
  const deleted = await getDb()
    .delete(teamChatLinkTokens)
    .where(lt(teamChatLinkTokens.expiresAt, sql`now()`))
    .returning({ tokenHash: teamChatLinkTokens.tokenHash })
  return deleted.length
}

const LEAVE_TIMEOUT_MS = 5000

/** Прощается с группой, которая больше не получает уведомления, и выходит из нее: иначе
 * бот молча висел бы в чате, и было бы непонятно, подключен ли он. Никогда не бросает. */
export async function leaveTeamChat(chatId: string, farewell: string): Promise<void> {
  await sendTelegramMessage(chatId, farewell)
  try {
    const res = await callTelegramApi(
      'leaveChat',
      { chat_id: chatId },
      AbortSignal.timeout(LEAVE_TIMEOUT_MS),
    )
    if (res.status !== 200) {
      baseLogger.warn(
        { event: 'telegram.team_chat.leave_failed', status: res.status },
        'Bot failed to leave the old team chat',
      )
    }
  } catch {
    baseLogger.warn(
      { event: 'telegram.team_chat.leave_failed' },
      'Bot failed to leave the old team chat',
    )
  }
}
