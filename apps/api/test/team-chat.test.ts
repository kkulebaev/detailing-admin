import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../src/db/client.js', () => ({ getDb: vi.fn() }))
vi.mock('../src/env.js', () => ({ env: { TELEGRAM_BOT_TOKEN: 'test-bot-token' } }))
vi.mock('../src/log.js', () => ({
  baseLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}))

import { createHash } from 'node:crypto'
import { getTableName, type Table } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { getDb } from '../src/db/client.js'
import {
  createTeamChatLinkToken,
  leaveTeamChat,
  linkTeamChatByToken,
  migrateTeamChat,
  unlinkTeamChatIf,
} from '../src/notifications/team-chat.js'
import { _setFetchForTest } from '../src/telegram.js'

const render = (w: unknown) => new PgDialect().sqlToQuery(w as never)
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

interface Call {
  op: string
  table: string
  where?: unknown
  set?: Record<string, unknown>
  values?: Record<string, unknown>
  conflictSet?: Record<string, unknown>
}

interface Opts {
  consumed?: { userId: string }[]
  // Строка users автора токена.
  author?: { role: string; login: string; firstName: string; lastName: string }
  // Текущая подключенная группа.
  current?: string
  // SELECT повторной доставки нашел погашенный токен при этой же группе.
  sameChat?: boolean
  // DELETE/UPDATE team_chat по chat id нашел строку.
  matched?: boolean
}

// Thenable-фейк Drizzle: результат зависит от операции и таблицы.
function makeDb(opts: Opts = {}) {
  const calls: Call[] = []
  const chain = (op: string, table: Table | undefined) => {
    const call: Call = { op, table: table ? getTableName(table) : '' }
    calls.push(call)
    const c: Record<string, unknown> = {}
    for (const m of ['limit', 'returning', 'innerJoin']) c[m] = () => c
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
    c.values = (v: Record<string, unknown>) => {
      call.values = v
      return c
    }
    c.onConflictDoUpdate = (v: { set: Record<string, unknown> }) => {
      call.conflictSet = v.set
      return c
    }
    const result = () => {
      if (call.table === 'team_chat' && (op === 'delete' || op === 'update'))
        return opts.matched ? [{ chatId: '-100' }] : []
      if (op === 'update') return opts.consumed ?? []
      if (op !== 'select') return []
      if (call.table === 'users') return opts.author ? [opts.author] : []
      if (call.table === 'team_chat') return opts.current ? [{ chatId: opts.current }] : []
      return opts.sameChat ? [{ id: true }] : []
    }
    c.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res)
    return c
  }
  const ops = {
    select: () => chain('select', undefined),
    delete: (t: Table) => chain('delete', t),
    update: (t: Table) => chain('update', t),
    insert: (t: Table) => chain('insert', t),
    execute: (q: unknown) => {
      calls.push({ op: 'execute', table: '', where: q })
      return Promise.resolve([])
    },
  }
  vi.mocked(getDb).mockReturnValue({
    ...ops,
    // Как настоящая транзакция: исключение доходит до вызывающего (откат).
    transaction: async (fn: (tx: typeof ops) => unknown) => fn(ops),
  } as never)
  return calls
}

const admin = { role: 'admin', login: 'anna', firstName: 'Анна', lastName: 'Ли' }

beforeEach(() => vi.mocked(getDb).mockReset())

describe('createTeamChatLinkToken', () => {
  it('в базу идет только sha256, прежние токены аккаунта гасятся, срок 10 минут', async () => {
    const calls = makeDb()
    const token = await createTeamChatLinkToken('u-admin')
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(calls.map((c) => `${c.op} ${c.table}`)).toEqual([
      'delete team_chat_link_tokens',
      'insert team_chat_link_tokens',
    ])
    expect(render(calls[0]!.where).params).toEqual(['u-admin'])
    const values = calls[1]!.values!
    expect(values.tokenHash).toBe(sha(token))
    expect(values.userId).toBe('u-admin')
    expect(render(values.expiresAt).params).toEqual([10])
  })
})

describe('linkTeamChatByToken', () => {
  const writes = (calls: Call[]) => calls.filter((c) => c.op === 'insert')

  it('гасит токен условным UPDATE: не погашен и не просрочен', async () => {
    const calls = makeDb({ consumed: [{ userId: 'u-admin' }], author: admin })
    await linkTeamChatByToken('tok', '-100', 'Студия')
    const consume = calls.find((c) => c.op === 'update')!
    expect(consume.table).toBe('team_chat_link_tokens')
    const where = render(consume.where)
    expect(where.sql).toBe(
      '("team_chat_link_tokens"."token_hash" = $1 and "team_chat_link_tokens"."used_at" is null and "team_chat_link_tokens"."expires_at" > now())',
    )
    expect(where.params).toEqual([sha('tok')])
  })

  it('первая группа: записывается с именем админа, вытеснять некого', async () => {
    const calls = makeDb({ consumed: [{ userId: 'u-admin' }], author: admin })
    expect(await linkTeamChatByToken('tok', '-100', 'Студия')).toEqual({
      result: 'linked',
      previousChatId: null,
    })
    const [insert] = writes(calls)
    expect(insert!.table).toBe('team_chat')
    expect(insert!.values).toEqual({ chatId: '-100', title: 'Студия', linkedByName: 'Анна Ли' })
    expect(insert!.conflictSet).toMatchObject({ chatId: '-100', title: 'Студия' })
    // Привязки идут по очереди даже при пустой таблице: прощание не потеряется.
    expect(calls[0]!.op).toBe('execute')
    expect(render(calls[0]!.where).sql).toBe("select pg_advisory_xact_lock(hashtext('team_chat'))")
  })

  it('без имени в профиле подписывается логином', async () => {
    const calls = makeDb({
      consumed: [{ userId: 'u-admin' }],
      author: { ...admin, firstName: '', lastName: '' },
    })
    await linkTeamChatByToken('tok', '-100', '')
    expect(writes(calls)[0]!.values!.linkedByName).toBe('anna')
  })

  it('другая группа вытесняет прежнюю, неотправленное для нее удаляется', async () => {
    const calls = makeDb({ consumed: [{ userId: 'u-admin' }], author: admin, current: '-42' })
    expect(await linkTeamChatByToken('tok', '-100', 'Студия')).toEqual({
      result: 'linked',
      previousChatId: '-42',
    })
    const drop = calls.find((c) => c.op === 'delete' && c.table === 'team_chat_messages')!
    expect(render(drop.where).sql).toBe('"team_chat_messages"."claimed_at" is null')
  })

  it('та же группа по новой ссылке — без прощания с самой собой', async () => {
    makeDb({ consumed: [{ userId: 'u-admin' }], author: admin, current: '-100' })
    expect(await linkTeamChatByToken('tok', '-100', 'Студия')).toEqual({
      result: 'linked',
      previousChatId: null,
    })
  })

  it('автор больше не админ — группа не записывается, транзакция откатывается', async () => {
    let rolledBack = false
    const calls = makeDb({ consumed: [{ userId: 'u-x' }], author: { ...admin, role: 'booker' } })
    const db = vi.mocked(getDb)() as unknown as { transaction: (fn: never) => Promise<unknown> }
    const run = db.transaction
    db.transaction = (fn) =>
      run(fn).catch((err: unknown) => {
        rolledBack = true
        throw err
      })
    expect(await linkTeamChatByToken('tok', '-100', 'Студия')).toEqual({ result: 'not_admin' })
    expect(writes(calls)).toHaveLength(0)
    // Откат возвращает токен: повтор того же апдейта снова скажет «только администратор».
    expect(rolledBack).toBe(true)
  })

  it('погашенный токен при этой же группе — «уже подключено»', async () => {
    const calls = makeDb({ sameChat: true })
    expect(await linkTeamChatByToken('tok', '-100', 'Студия')).toEqual({
      result: 'already_linked',
    })
    expect(writes(calls)).toHaveLength(0)
  })

  it('просроченный или чужой токен — «ссылка устарела»', async () => {
    const calls = makeDb()
    expect(await linkTeamChatByToken('tok', '-100', 'Студия')).toEqual({ result: 'expired' })
    expect(writes(calls)).toHaveLength(0)
  })
})

describe('unlinkTeamChatIf', () => {
  it('удаляет только группу с этим chat id и ее неотправленное', async () => {
    const calls = makeDb({ matched: true })
    expect(await unlinkTeamChatIf('-100')).toBe(true)
    const del = calls.find((c) => c.op === 'delete' && c.table === 'team_chat')!
    expect(render(del.where).sql).toBe('"team_chat"."chat_id" = $1')
    expect(render(del.where).params).toEqual(['-100'])
    expect(calls.some((c) => c.table === 'team_chat_messages')).toBe(true)
  })

  it('подключена другая группа — ничего не трогает', async () => {
    const calls = makeDb()
    expect(await unlinkTeamChatIf('-100')).toBe(false)
    expect(calls.some((c) => c.table === 'team_chat_messages')).toBe(false)
  })
})

describe('migrateTeamChat', () => {
  it('меняет chat id, только если привязана старая группа', async () => {
    const calls = makeDb({ matched: true })
    expect(await migrateTeamChat('-42', '-100500')).toBe(true)
    const upd = calls.find((c) => c.op === 'update')!
    expect(upd.table).toBe('team_chat')
    expect(upd.set).toEqual({ chatId: '-100500' })
    expect(render(upd.where).params).toEqual(['-42'])
  })
})

describe('leaveTeamChat', () => {
  it('прощается и выходит; сбой leaveChat не бросает', async () => {
    const methods: [string, unknown][] = []
    _setFetchForTest(async (url, init) => {
      const method = String(url).split('/').pop()!
      methods.push([method, JSON.parse(String(init!.body)).chat_id])
      if (method === 'leaveChat') throw new Error('network down')
      return Response.json({ ok: true, result: true })
    })
    await expect(leaveTeamChat('-42', 'Пока')).resolves.toBeUndefined()
    expect(methods).toEqual([
      ['sendMessage', '-42'],
      ['leaveChat', '-42'],
    ])
  })
})
