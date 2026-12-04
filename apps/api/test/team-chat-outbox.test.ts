import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../src/env.js', () => ({ env: { TELEGRAM_BOT_TOKEN: 'test-bot-token' } }))
vi.mock('../src/db/client.js', () => ({ getDb: vi.fn() }))
vi.mock('../src/log.js', () => ({
  baseLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}))
vi.mock('../src/boot.js', () => ({ isDbReady: vi.fn().mockReturnValue(true) }))
vi.mock('../src/notifications/team-chat.js', () => ({
  getTeamChat: vi.fn(),
  migrateTeamChat: vi.fn(),
  unlinkTeamChatIf: vi.fn(),
}))

import { getTableName, type Table } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { getDb } from '../src/db/client.js'
import type { TeamChatMessageRow } from '../src/db/schema.js'
import { getTeamChat, migrateTeamChat, unlinkTeamChatIf } from '../src/notifications/team-chat.js'
import {
  _resetTeamChatDeliveryForTest,
  deliverTeamChatMessages,
  drainTeamChat,
  insertTeamChatMessage,
  sweepTeamChat,
} from '../src/notifications/team-chat-outbox.js'
import { _setFetchForTest } from '../src/telegram.js'

const render = (w: unknown) => new PgDialect().sqlToQuery(w as never)

const row = (id: number): TeamChatMessageRow => ({
  id,
  text: `<b>msg ${id}</b>`,
  createdAt: new Date(),
  claimedAt: null,
})

interface Call {
  op: string
  table: string
  set?: Record<string, unknown>
  values?: unknown
  where?: unknown
}

// Outbox в памяти: SELECT из team_chat_messages отдает незанятые строки по id, UPDATE
// занимает одну строку по id из WHERE (если свободна) или снимает отметку.
function makeDb(opts: { store?: TeamChatMessageRow[]; chatConnected?: boolean } = {}) {
  const store = opts.store ?? []
  const calls: Call[] = []
  const chain = (op: string, table?: Table) => {
    const call: Call = { op, table: table ? getTableName(table) : '' }
    calls.push(call)
    const c: Record<string, unknown> = {}
    for (const m of ['orderBy', 'limit', 'returning']) c[m] = () => c
    c.from = (t: Table) => {
      call.table = getTableName(t)
      return c
    }
    c.where = (w: unknown) => {
      call.where = w
      return c
    }
    c.set = (v: Record<string, unknown>) => {
      call.set = v
      return c
    }
    c.values = (v: unknown) => {
      call.values = v
      return c
    }
    const result = (): unknown => {
      if (op === 'select' && call.table === 'team_chat')
        return opts.chatConnected ? [{ id: true }] : []
      if (op === 'select') return store.filter((r) => !r.claimedAt).toSorted((a, b) => a.id - b.id)
      if (op === 'insert') return [row(1)]
      if (op !== 'update') return []
      const ids = render(call.where).params as number[]
      if (call.set?.claimedAt === null) {
        for (const r of store) if (ids.includes(r.id)) r.claimedAt = null
        return []
      }
      const target = store.find((r) => r.id === ids[0] && !r.claimedAt)
      if (!target) return []
      target.claimedAt = new Date()
      return [target]
    }
    c.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res)
    return c
  }
  const ops = {
    select: () => chain('select'),
    update: (t: Table) => chain('update', t),
    insert: (t: Table) => chain('insert', t),
    delete: (t: Table) => chain('delete', t),
  }
  const transaction = async (fn: (tx: typeof ops) => unknown) => fn(ops)
  vi.mocked(getDb).mockReturnValue({ ...ops, transaction } as never)
  return { calls, store, tx: { ...ops, transaction } }
}

// Число — статус ответа; объект — статус и parameters из тела ошибки.
type TgAnswer = number | { status: number; parameters: Record<string, unknown> }

function fakeTelegram(answers: TgAnswer[]) {
  const sent: { chat_id: string; text: string }[] = []
  _setFetchForTest(async (_url, init) => {
    sent.push(JSON.parse(String(init!.body)))
    const answer = answers.shift() ?? 200
    const status = typeof answer === 'number' ? answer : answer.status
    const parameters =
      typeof answer === 'number'
        ? status === 429
          ? { retry_after: 5 }
          : undefined
        : answer.parameters
    return Response.json(
      parameters ? { ok: false, parameters } : { ok: status === 200, result: true },
      { status },
    )
  })
  return sent
}

const chat = { chatId: '-100', title: 'Студия', linkedAt: new Date(), linkedByName: 'Анна' }

beforeEach(() => {
  _resetTeamChatDeliveryForTest()
  vi.mocked(getTeamChat).mockReset().mockResolvedValue(chat)
  vi.mocked(migrateTeamChat).mockReset().mockResolvedValue(true)
  vi.mocked(unlinkTeamChatIf).mockReset().mockResolvedValue(true)
})

describe('insertTeamChatMessage', () => {
  it('группа подключена: пишет HTML с экранированием', async () => {
    const { calls, tx } = makeDb({ chatConnected: true })
    const rows = await insertTeamChatMessage(tx as never, () => ({
      title: 'Новая запись',
      lines: ['Kia <Rio> & Co'],
    }))
    expect(rows).toHaveLength(1)
    const insert = calls.find((c) => c.op === 'insert')!
    expect(insert.table).toBe('team_chat_messages')
    expect(insert.values).toEqual({ text: '<b>Новая запись</b>\nKia &lt;Rio&gt; &amp; Co' })
  })

  it('группы нет — ничего не пишет и текст не строит', async () => {
    const { calls, tx } = makeDb()
    const build = vi.fn()
    expect(await insertTeamChatMessage(tx as never, build)).toEqual([])
    expect(build).not.toHaveBeenCalled()
    expect(calls.some((c) => c.op === 'insert')).toBe(false)
  })

  it('сбой базы не бросает наружу', async () => {
    const tx = { transaction: () => Promise.reject(new Error('db down')) }
    expect(await insertTeamChatMessage(tx as never, () => null)).toEqual([])
  })
})

describe('deliverTeamChatMessages', () => {
  it('строки уходят в группу по порядку id', async () => {
    makeDb({ store: [row(2), row(1)] })
    const sent = fakeTelegram([])
    deliverTeamChatMessages([row(2)])
    await drainTeamChat(1000)
    expect(sent.map((s) => [s.chat_id, s.text])).toEqual([
      ['-100', '<b>msg 1</b>'],
      ['-100', '<b>msg 2</b>'],
    ])
  })

  it('строку, занятую другим отправителем, не шлет', async () => {
    makeDb({ store: [{ ...row(1), claimedAt: new Date() }] })
    const sent = fakeTelegram([])
    deliverTeamChatMessages([row(1)])
    await drainTeamChat(1000)
    expect(sent).toHaveLength(0)
  })

  it('группа отключена — не занимает и не шлет', async () => {
    vi.mocked(getTeamChat).mockResolvedValue(null)
    const { calls } = makeDb({ store: [row(1)] })
    const sent = fakeTelegram([])
    deliverTeamChatMessages([row(1)])
    await drainTeamChat(1000)
    expect(sent).toHaveLength(0)
    expect(calls.some((c) => c.op === 'update')).toBe(false)
  })

  it.each([429, 502])(
    '%i: строка возвращается в outbox, хвост не занят, до паузы новые не шлются',
    async (status) => {
      const { store } = makeDb({ store: [row(1), row(2), row(3)] })
      const sent = fakeTelegram([200, status])
      deliverTeamChatMessages([row(3)])
      await drainTeamChat(1000)
      expect(sent).toHaveLength(2)
      // Отказанная строка 2 и неначатая 3 свободны: их дошлет sweeper, ничего не теряется.
      expect(store.map((r) => [r.id, r.claimedAt !== null])).toEqual([
        [1, true],
        [2, false],
        [3, false],
      ])

      store.push(row(4))
      deliverTeamChatMessages([row(4)])
      await drainTeamChat(1000)
      expect(sent).toHaveLength(2)
    },
  )

  it('403: группа отвязывается, остальное не шлется', async () => {
    makeDb({ store: [row(1), row(2)] })
    const sent = fakeTelegram([403])
    deliverTeamChatMessages([row(2)])
    await drainTeamChat(1000)
    expect(sent).toHaveLength(1)
    expect(vi.mocked(unlinkTeamChatIf)).toHaveBeenCalledWith('-100')
  })

  it('400 с migrate_to_chat_id: привязка переезжает, строка и хвост уходят на новый id', async () => {
    makeDb({ store: [row(1), row(2)] })
    vi.mocked(getTeamChat)
      .mockResolvedValueOnce(chat)
      .mockResolvedValue({ ...chat, chatId: '-100777' })
    const sent = fakeTelegram([{ status: 400, parameters: { migrate_to_chat_id: -100777 } }])
    deliverTeamChatMessages([row(2)])
    await drainTeamChat(1000)
    expect(vi.mocked(migrateTeamChat)).toHaveBeenCalledWith('-100', '-100777')
    expect(sent.map((s) => [s.chat_id, s.text])).toEqual([
      ['-100', '<b>msg 1</b>'],
      ['-100777', '<b>msg 1</b>'],
      ['-100777', '<b>msg 2</b>'],
    ])
  })

  it('400 с migrate_to_chat_id, а группу тем временем сменили — повтора нет', async () => {
    makeDb({ store: [row(1)] })
    vi.mocked(getTeamChat)
      .mockResolvedValueOnce(chat)
      .mockResolvedValue({ ...chat, chatId: '-555' })
    vi.mocked(migrateTeamChat).mockResolvedValue(false)
    const sent = fakeTelegram([{ status: 400, parameters: { migrate_to_chat_id: -100777 } }])
    deliverTeamChatMessages([row(1)])
    await drainTeamChat(1000)
    expect(sent.map((s) => s.chat_id)).toEqual(['-100'])
  })

  it('сбой базы при миграции возвращает строку в outbox', async () => {
    const { store } = makeDb({ store: [row(1)] })
    vi.mocked(migrateTeamChat).mockRejectedValue(new Error('db down'))
    fakeTelegram([{ status: 400, parameters: { migrate_to_chat_id: -100777 } }])
    deliverTeamChatMessages([row(1)])
    await drainTeamChat(1000)
    expect(store[0]!.claimedAt).toBeNull()
  })

  it('400 по одной строке не мешает следующим', async () => {
    makeDb({ store: [row(1), row(2)] })
    const sent = fakeTelegram([400, 200])
    deliverTeamChatMessages([row(2)])
    await drainTeamChat(1000)
    expect(sent).toHaveLength(2)
  })
})

describe('sweepTeamChat', () => {
  it('берет незанятые строки за 15 минут, кроме самых свежих', async () => {
    const { calls } = makeDb({ store: [row(5)] })
    const sent = fakeTelegram([])
    await sweepTeamChat()
    await drainTeamChat(1000)
    const select = calls.find((c) => c.op === 'select')!
    expect(render(select.where).sql).toBe(
      '("team_chat_messages"."claimed_at" is null and "team_chat_messages"."created_at" > now() - make_interval(mins => $1) and "team_chat_messages"."created_at" < now() - make_interval(secs => $2))',
    )
    expect(sent).toHaveLength(1)
  })
})
