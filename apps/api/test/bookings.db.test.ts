import { describe, it, expect, vi, afterEach } from 'vitest'

// Тестируемый маппер чистый, но импорт db/bookings.js тянет db/client.js → env.js.
// Подменяем client, чтобы цепочка env вообще не загружалась.
vi.mock('../src/db/client.js', () => ({ getDb: vi.fn() }))
// Общий чат проверяется в team-chat-outbox.test; здесь только что мутации его зовут.
vi.mock('../src/notifications/team-chat-outbox.js', () => ({
  insertTeamChatMessage: vi.fn().mockResolvedValue([]),
  deliverTeamChatMessages: vi.fn(),
}))

// db/bookings.js теперь импортирует логгер (сбои junction пишут warning);
// подменяем его, чтобы цепочка env не загружалась, а warn можно было проверить.
vi.mock('../src/log.js', () => ({
  baseLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}))

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PgDialect } from 'drizzle-orm/pg-core'
import { bookingSchema } from '@detailing-admin/shared/booking'
import {
  bookingToDbRow,
  deleteBooking,
  insertBooking,
  listBookings,
  restoreBooking,
  updateBooking,
} from '../src/db/bookings.js'
import { getDb } from '../src/db/client.js'
import {
  deliverTeamChatMessages,
  insertTeamChatMessage,
} from '../src/notifications/team-chat-outbox.js'
import { baseLogger } from '../src/log.js'

function makeBooking(over: Record<string, unknown> = {}) {
  return bookingSchema.parse({
    dateFrom: '04.06.2026',
    time: '10:00',
    name: 'Иван',
    phone: '8 (900) 123-45-67',
    car: 'Toyota Camry',
    service: 'Полировка',
    amount: 5000,
    master: ['Мастер А'],
    responsible: 'Мастер Б',
    carClass: 3,
    ...over,
  })
}

const META = {
  idempotencyKey: 'k1',
  clientId: 'c1' as string | null,
  carId: 'car-1' as string | null,
  sheetRow: 5 as number | null,
  sheetRange: 'Запись 2026!A5' as string | null,
}

const ACTOR = { id: 'u1', login: 'admin', name: 'Админ' }

describe('bookingToDbRow', () => {
  it('маппит однодневную запись с ISO-датами и снимком телефона в E.164', () => {
    const row = bookingToDbRow(makeBooking(), META)
    expect(row).toMatchObject({
      idempotencyKey: 'k1',
      clientId: 'c1',
      name: 'Иван',
      phone: '+79001234567',
      car: 'Toyota Camry',
      service: 'Полировка',
      amount: 5000,
      amountFormula: null,
      dateFrom: '2026-06-04',
      dateTo: null,
      timeFrom: '10:00',
      timeTo: null,
      carClass: 3,
      carId: 'car-1',
      sheetRow: 5,
      sheetRange: 'Запись 2026!A5',
    })
  })

  it('сохраняет dateTo/timeTo и формулу суммы для многодневной записи', () => {
    const row = bookingToDbRow(
      makeBooking({ dateTo: '06.06.2026', timeTo: '18:00', amountFormula: '=2000+3000' }),
      META,
    )
    expect(row.dateFrom).toBe('2026-06-04')
    expect(row.dateTo).toBe('2026-06-06')
    expect(row.timeFrom).toBe('10:00')
    expect(row.timeTo).toBe('18:00')
    expect(row.amountFormula).toBe('=2000+3000')
  })

  it('пробрасывает пустую ссылку на клиента и по умолчанию делает note пустым', () => {
    const row = bookingToDbRow(makeBooking(), { ...META, clientId: null })
    expect(row.clientId).toBeNull()
    expect(row.note).toBe('')
  })

  it('записывает id-ссылку на машину из meta (в том числе null, если она не найдена)', () => {
    expect(bookingToDbRow(makeBooking(), META).carId).toBe('car-1')
    expect(bookingToDbRow(makeBooking(), { ...META, carId: null }).carId).toBeNull()
  })

  it('записывает переданный responsibleId, а без него по умолчанию ставит null', () => {
    expect(bookingToDbRow(makeBooking(), META, 7).responsibleId).toBe(7)
    expect(bookingToDbRow(makeBooking(), META).responsibleId).toBeNull()
  })
})

describe('фильтр по мастеру в listBookings', () => {
  // Thenable-заглушка query builder с очередью результатов на каждый await: каждый
  // метод цепочки возвращает `this`, а каждый await терминала резолвит следующий
  // результат из очереди. Порядок запросов при фильтре по мастеру: resolveMasterIds,
  // items, count. Каждый вызов `.where()` запоминает свое условие для проверки.
  function fakeDb(selectResults: unknown[], captured: unknown[], ordered: unknown[][] = []) {
    const q = [...selectResults]
    const chain: Record<string, unknown> = {
      select: () => chain,
      from: () => chain,
      innerJoin: () => chain,
      where: (w: unknown) => {
        captured.push(w)
        return chain
      },
      orderBy: (...cols: unknown[]) => {
        ordered.push(cols)
        return chain
      },
      limit: () => chain,
      offset: () => chain,
      then: (resolve: (v: unknown) => unknown) => resolve(q.shift() ?? []),
    }
    return chain
  }

  const renderAll = (captured: unknown[]) =>
    captured.filter((c) => c !== undefined).map((c) => new PgDialect().sqlToQuery(c as never))

  it('откатывается на пересечение со снимком `master`, если имена не резолвятся в id', async () => {
    const captured: unknown[] = []
    // resolveMasterIds → [] (неизвестные имена); items → []; count → 0.
    vi.mocked(getDb).mockReturnValue(fakeDb([[], [], [{ count: 0 }]], captured) as never)

    await listBookings({ limit: 10, offset: 0, master: ['Петр', 'Анна'] })

    const rendered = renderAll(captured)
    const overlap = rendered.find((r) => r.sql.includes('&&'))
    expect(overlap).toBeTruthy()
    expect(overlap!.sql).toContain('"master"')
    // drizzle передает массив литералом Postgres.
    expect(overlap!.params).toContain('{"Петр","Анна"}')
    // id не найден → нет ветки EXISTS по junction.
    expect(rendered.some((r) => /exists/i.test(r.sql))).toBe(false)
  })

  it('ищет в junction по найденным id (находит записи после переименования) плюс запасной вариант по снимку', async () => {
    const captured: unknown[] = []
    // resolveMasterIds → id 9 и 4; items → []; count → 0.
    vi.mocked(getDb).mockReturnValue(
      fakeDb(
        [
          [
            { id: 9, name: 'Петр' },
            { id: 4, name: 'Анна' },
          ],
          [],
          [{ count: 0 }],
        ],
        captured,
      ) as never,
    )

    await listBookings({ limit: 10, offset: 0, master: ['Петр', 'Анна'] })

    const rendered = renderAll(captured)
    const idClause = rendered.find((r) => /exists/i.test(r.sql) && r.sql.includes('&&'))
    expect(idClause).toBeTruthy()
    // EXISTS по junction с любым из найденных id ИЛИ любое имя из снимка.
    expect(idClause!.sql).toContain('booking_masters')
    expect(idClause!.params).toEqual([9, 4, '{"Петр","Анна"}'])
  })

  it('не строит where, если фильтры не заданы', async () => {
    const captured: unknown[] = []
    // Нет фильтра по мастеру → нет resolveMasterIds; items → []; count → 0.
    vi.mocked(getDb).mockReturnValue(fakeDb([[], [{ count: 0 }]], captured) as never)

    await listBookings({ limit: 10, offset: 0 })

    // where равен undefined → заглушку все равно вызывают с undefined.
    expect(captured[0]).toBeUndefined()
  })

  it('фильтрует по любому из выбранных статусов готовности', async () => {
    const captured: unknown[] = []
    vi.mocked(getDb).mockReturnValue(fakeDb([[], [{ count: 0 }]], captured) as never)

    await listBookings({ limit: 10, offset: 0, readiness: ['В работе', 'Выдана', ''] })

    const [where] = renderAll(captured)
    expect(where!.sql).toContain('"readiness" in (')
    expect(where!.params).toEqual(['В работе', 'Выдана', ''])
  })

  it('не фильтрует по готовности при пустом списке статусов', async () => {
    const captured: unknown[] = []
    vi.mocked(getDb).mockReturnValue(fakeDb([[], [{ count: 0 }]], captured) as never)

    await listBookings({ limit: 10, offset: 0, readiness: [] })

    expect(captured[0]).toBeUndefined()
  })

  it.each([
    [undefined, 'desc'],
    ['desc', 'desc'],
    ['asc', 'asc'],
  ] as const)(
    'сортирует по дате, времени записи, затем по времени создания, sort=%s → %s',
    async (sort, dir) => {
      const ordered: unknown[][] = []
      vi.mocked(getDb).mockReturnValue(fakeDb([[], [{ count: 0 }]], [], ordered) as never)

      await listBookings({ limit: 10, offset: 0, sort })

      const sqls = ordered[0].map((c) => new PgDialect().sqlToQuery(c as never).sql)
      expect(sqls).toEqual([
        `"bookings"."date_from" ${dir}`,
        `"bookings"."time_from" ${dir}`,
        `"bookings"."created_at" ${dir}`,
      ])
    },
  )
})

describe('withLiveMasterNames (обогащение при чтении через listBookings)', () => {
  // Очередь результатов на каждый await, покрывающая всю цепочку чтения. Порядок
  // запросов без фильтра по мастеру: items, count, связи junction, имена ответственных.
  function fakeDb(selectResults: unknown[]) {
    const q = [...selectResults]
    const chain: Record<string, unknown> = {
      select: () => chain,
      from: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      then: (resolve: (v: unknown) => unknown) => resolve(q.shift() ?? []),
    }
    return chain
  }

  function row(over: Record<string, unknown> = {}) {
    return {
      id: 'bk1',
      master: ['Снимок А', 'Снимок Б'],
      responsible: 'Снимок Отв',
      responsibleId: null as number | null,
      ...over,
    }
  }

  it('накладывает актуальные имена из junction (переименование видно по всей истории)', async () => {
    vi.mocked(getDb).mockReturnValue(
      fakeDb([
        [row({ responsibleId: 7 })], // items
        [{ count: 1 }], // count
        [
          { bookingId: 'bk1', position: 0, name: 'Живое А' },
          { bookingId: 'bk1', position: 1, name: 'Живое Б' },
        ], // связи junction
        [{ id: 7, name: 'Живой Отв' }], // имена ответственных
      ]) as never,
    )

    const { items } = await listBookings({ limit: 10, offset: 0 })
    expect(items[0].master).toEqual(['Живое А', 'Живое Б'])
    expect(items[0].responsible).toBe('Живой Отв')
  })

  it('расставляет актуальные имена по position независимо от порядка строк', async () => {
    vi.mocked(getDb).mockReturnValue(
      fakeDb([
        [row()], // items (responsibleId равен null → без запроса ответственного)
        [{ count: 1 }],
        [
          { bookingId: 'bk1', position: 1, name: 'Живое Б' },
          { bookingId: 'bk1', position: 0, name: 'Живое А' },
        ],
      ]) as never,
    )

    const { items } = await listBookings({ limit: 10, offset: 0 })
    expect(items[0].master).toEqual(['Живое А', 'Живое Б'])
  })

  it('берет снимок для несопоставленного слота и для ответственного с null', async () => {
    vi.mocked(getDb).mockReturnValue(
      fakeDb([
        [row()], // responsibleId равен null
        [{ count: 1 }],
        [{ bookingId: 'bk1', position: 0, name: 'Живое А' }], // связан только слот 0
      ]) as never,
    )

    const { items } = await listBookings({ limit: 10, offset: 0 })
    // Слот 0 → актуальное, слот 1 → снимок; у ответственного нет id → снимок.
    expect(items[0].master).toEqual(['Живое А', 'Снимок Б'])
    expect(items[0].responsible).toBe('Снимок Отв')
  })

  it('берет ответственного из снимка, если id больше не резолвится', async () => {
    vi.mocked(getDb).mockReturnValue(
      fakeDb([
        [row({ responsibleId: 99 })],
        [{ count: 1 }],
        [], // нет связей junction
        [], // id ответственного 99 ни во что не резолвится (удален)
      ]) as never,
    )

    const { items } = await listBookings({ limit: 10, offset: 0 })
    expect(items[0].master).toEqual(['Снимок А', 'Снимок Б'])
    expect(items[0].responsible).toBe('Снимок Отв')
  })

  it('берет автора из записи `create` в журнале: имя, иначе логин, иначе null', async () => {
    vi.mocked(getDb).mockReturnValue(
      fakeDb([
        [row({ id: 'bk1' }), row({ id: 'bk2' }), row({ id: 'bk3' })],
        [{ count: 3 }],
        [], // нет связей junction
        [
          { entityId: 'bk1', actorLogin: 'anna', actorName: 'Анна' },
          { entityId: 'bk2', actorLogin: 'booker', actorName: '' },
        ], // записи `create` в журнале; у bk3 ее нет
      ]) as never,
    )

    const { items } = await listBookings({ limit: 10, offset: 0 })
    expect(items.map((i) => i.createdBy)).toEqual(['Анна', 'booker', null])
  })
})

// Thenable-фейк query builder с очередями результатов на каждую операцию. Терминальные
// методы возвращают `this`; await резолвит следующий результат из очереди операции,
// с которой началась цепочка. `Error` в очереди insert/delete приводит к reject (имитация
// сбоя junction). Данные `.values()` и вызовы delete запоминаются.
interface WriteCapture {
  inserts: Array<Record<string, unknown> | Array<Record<string, unknown>>>
  sets: Array<Record<string, unknown>>
  deletes: number
}

function makeWriteDb(opts: {
  selectResults?: unknown[]
  insertResults?: unknown[]
  updateResults?: unknown[]
  deleteResults?: unknown[]
}): { db: ReturnType<typeof getDb>; capture: WriteCapture } {
  const selectQ = [...(opts.selectResults ?? [])]
  const insertQ = [...(opts.insertResults ?? [])]
  const updateQ = [...(opts.updateResults ?? [])]
  const deleteQ = [...(opts.deleteResults ?? [])]
  const capture: WriteCapture = { inserts: [], sets: [], deletes: 0 }

  const chain = (resolve: () => unknown) => {
    const c: Record<string, unknown> = {}
    const passthrough = () => c
    c.from = passthrough
    c.innerJoin = passthrough
    c.where = passthrough
    c.orderBy = passthrough
    c.limit = passthrough
    c.for = passthrough
    c.returning = passthrough
    c.onConflictDoNothing = passthrough
    c.set = (v: Record<string, unknown>) => {
      capture.sets.push(v)
      return c
    }
    c.values = (v: Record<string, unknown> | Array<Record<string, unknown>>) => {
      capture.inserts.push(v)
      return c
    }
    c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      Promise.resolve().then(resolve).then(res, rej)
    return c
  }

  const pull = (q: unknown[]) => {
    const r = q.shift()
    if (r instanceof Error) throw r
    return r ?? []
  }

  const db: Record<string, unknown> = {
    // Транзакция выполняет колбэк на том же фейке: очереди общие.
    transaction: (fn: (tx: unknown) => unknown) => fn(db),
    select: () => chain(() => pull(selectQ)),
    insert: () => chain(() => pull(insertQ)),
    update: () => chain(() => pull(updateQ)),
    delete: () => {
      capture.deletes++
      return chain(() => pull(deleteQ))
    },
  }

  return { db: db as unknown as ReturnType<typeof getDb>, capture }
}

afterEach(() => {
  vi.mocked(baseLogger.warn).mockClear()
})

describe('id-ссылка на мастера в insertBooking', () => {
  it('записывает responsible_id и по одной строке junction на каждого найденного мастера (не на ответственного)', async () => {
    const { db, capture } = makeWriteDb({
      // resolveMasterIds → оба имени известны.
      selectResults: [
        [
          { id: 1, name: 'Мастер А' },
          { id: 2, name: 'Мастер Б' },
        ],
      ],
      // insert в bookings возвращает новый id; insert в junction резолвится пустым.
      insertResults: [[{ id: 'bk1' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const ok = await insertBooking(makeBooking(), META)
    expect(ok).toBe(true)

    // Первый insert — строка bookings с найденным id ответственного.
    expect((capture.inserts[0] as Record<string, unknown>).responsibleId).toBe(2)
    // Второй insert — junction: только назначенный мастер (id 1), но не мастер, который
    // лишь ответственный (id 2); position привязывает его к слоту 0 снимка.
    expect(capture.inserts[1]).toEqual([{ bookingId: 'bk1', masterId: 1, position: 0 }])
  })

  it('пропускает строку junction для несопоставленного имени мастера', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [
        [
          { id: 1, name: 'Мастер А' },
          { id: 2, name: 'Мастер Б' },
        ],
      ],
      insertResults: [[{ id: 'bk1' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await insertBooking(makeBooking({ master: ['Мастер А', 'Неизвестный'] }), META)

    expect(capture.inserts[1]).toEqual([{ bookingId: 'bk1', masterId: 1, position: 0 }])
  })

  it('привязывает position к слоту снимка, даже если предыдущий мастер не сопоставлен', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [
        [
          { id: 1, name: 'Мастер А' },
          { id: 2, name: 'Мастер Б' },
        ],
      ],
      insertResults: [[{ id: 'bk1' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    // 'Мастер Б' стоит в слоте 1 (слот 0 не сопоставлен) → position должен быть 1, а не 0.
    await insertBooking(makeBooking({ master: ['Неизвестный', 'Мастер Б'] }), META)

    expect(capture.inserts[1]).toEqual([{ bookingId: 'bk1', masterId: 2, position: 1 }])
  })

  it('не трогает junction, когда конфликт ничего не вставил (повтор после TTL)', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [
        [
          { id: 1, name: 'Мастер А' },
          { id: 2, name: 'Мастер Б' },
        ],
      ],
      // Конфликт → id не возвращается.
      insertResults: [[]],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const ok = await insertBooking(makeBooking(), META)
    expect(ok).toBe(false)
    // Выполнился только insert в bookings; insert в junction не было.
    expect(capture.inserts).toHaveLength(1)
  })

  it('ставит responsible_id в null, если имя ответственного неизвестно', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }]],
      insertResults: [[{ id: 'bk1' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await insertBooking(makeBooking(), META)
    expect((capture.inserts[0] as Record<string, unknown>).responsibleId).toBeNull()
  })
})

describe('строки услуг записи', () => {
  const LINES = [
    { serviceId: 5, section: 'Химчистка', name: 'Потолок', price: 2000, quantity: 1 },
    { serviceId: 6, section: 'Химчистка', name: 'Удаленная', price: 1500, quantity: 2 },
  ]

  it('insertBooking пишет строки по порядку и обнуляет связь с услугой, которой нет в прайсе', async () => {
    const { db, capture } = makeWriteDb({
      // resolveMasterIds, затем проверка, какие услуги еще есть в прайсе.
      selectResults: [[{ id: 1, name: 'Мастер А' }], [{ id: 5 }]],
      insertResults: [[{ id: 'bk1' }], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await insertBooking(makeBooking({ services: LINES, discount: 300 }), META)

    expect((capture.inserts[0] as Record<string, unknown>).discount).toBe(300)
    expect(capture.inserts[1]).toEqual([
      { bookingId: 'bk1', position: 0, ...LINES[0] },
      { bookingId: 'bk1', position: 1, ...LINES[1], serviceId: null },
    ])
  })

  it('updateBooking заменяет строки в транзакции правки', async () => {
    const locked = { id: 'bk1', master: ['Мастер А'], amount: 5000, discount: 300 }
    const { db, capture } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [locked], [{ id: 5 }, { id: 6 }]],
      updateResults: [[locked]],
      insertResults: [[], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking('bk1', makeBooking({ services: LINES }), null, null, ACTOR)

    // Первый delete — строки услуг (в транзакции), второй — связи с мастерами.
    expect(capture.deletes).toBe(2)
    expect(capture.inserts[0]).toEqual([
      { bookingId: 'bk1', position: 0, ...LINES[0] },
      { bookingId: 'bk1', position: 1, ...LINES[1] },
    ])
    // Скидку правка не прислала — остается прежней.
    expect(capture.sets[0]).toMatchObject({ discount: 300 })
  })

  it('updateBooking без services не трогает сохраненные строки', async () => {
    const locked = { id: 'bk1', master: ['Мастер А'], amount: 5000, discount: 0 }
    const { db, capture } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [locked]],
      updateResults: [[locked]],
      insertResults: [[]],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking('bk1', makeBooking(), null, null, ACTOR)

    expect(capture.deletes).toBe(1)
  })
})

describe('id-ссылка на мастера в updateBooking', () => {
  it('атомарно обновляет responsible_id и перезаписывает junction (delete + повторный insert)', async () => {
    const updatedRow = { id: 'bk1', master: ['Мастер А'] }
    const { db, capture } = makeWriteDb({
      selectResults: [
        [
          { id: 1, name: 'Мастер А' },
          { id: 2, name: 'Мастер Б' },
        ],
        [updatedRow],
      ],
      updateResults: [[updatedRow]],
      insertResults: [[]],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const row = await updateBooking('bk1', makeBooking(), 'client-1', 'car-9', ACTOR)
    expect(row).toEqual({ ...updatedRow, createdBy: null, services: [] })
    // Поля, клиент, машина и id ответственного выставляются в одном атомарном update.
    expect(capture.sets[0]).toMatchObject({
      clientId: 'client-1',
      carId: 'car-9',
      responsibleId: 2,
    })
    // Старые связи очищены, найденный мастер вставлен заново со своей позицией из снимка.
    expect(capture.deletes).toBe(1)
    expect(capture.inserts[0]).toEqual([{ bookingId: 'bk1', masterId: 1, position: 0 }])
  })

  it.each([
    ['телефон прежний', {}, { clientId: 'client-1', carId: 'car-9' }],
    ['сменилась машина', { car: 'Lada' }, { clientId: 'client-1', carId: null }],
    ['сменился телефон', { phone: '+79990000000' }, { clientId: null, carId: null }],
  ])('неизвестная связь с клиентом: %s', async (_name, over, links) => {
    const { phone, car, plate } = makeBooking()
    const before = {
      id: 'bk1',
      master: ['Мастер А'],
      phone,
      car: [car, plate].filter(Boolean).join(', '),
      clientId: 'client-1',
      carId: 'car-9',
    }
    const { db, capture } = makeWriteDb({
      selectResults: [[], [before]],
      updateResults: [[before]],
      insertResults: [[]],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking('bk1', makeBooking(over), undefined, undefined, ACTOR)
    expect(capture.sets[0]).toMatchObject(links)
  })

  it('возвращает обновленную строку, даже если перезапись junction падает (best-effort)', async () => {
    const updatedRow = { id: 'bk1', master: ['Мастер А'] }
    const { db } = makeWriteDb({
      selectResults: [
        [
          { id: 1, name: 'Мастер А' },
          { id: 2, name: 'Мастер Б' },
        ],
        [updatedRow],
      ],
      updateResults: [[updatedRow]],
      // Повторный insert в junction отклоняется.
      insertResults: [new Error('junction insert failed')],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const row = await updateBooking('bk1', makeBooking(), 'client-1', 'car-9', ACTOR)
    // Инвариант PATCH: обновление полей сохраняется; сбой проглатывается и логируется.
    expect(row).toEqual({ ...updatedRow, createdBy: null, services: [] })
    expect(vi.mocked(baseLogger.warn)).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'booking.junction_update_failed' }),
      expect.any(String),
    )
  })

  it('возвращает строку с актуальными именами мастеров из перезаписанного junction', async () => {
    const updatedRow = {
      id: 'bk1',
      master: ['Снимок А'],
      responsible: 'Снимок Отв',
      responsibleId: null,
    }
    const { db } = makeWriteDb({
      // [0] resolveMasterIds, [1] блокировка строки, [2]–[4] мастера «было» по связям,
      // по снимку и их аккаунты для уведомлений, [5] связи junction для обогащения.
      selectResults: [
        [{ id: 1, name: 'Мастер А' }],
        [updatedRow],
        [],
        [],
        [],
        [{ bookingId: 'bk1', position: 0, name: 'Живое А' }],
      ],
      updateResults: [[updatedRow]],
      insertResults: [[]],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const row = await updateBooking('bk1', makeBooking(), 'client-1', 'car-9', ACTOR)
    // Возвращенная строка несет текущее имя мастера, а не снимок.
    expect(row?.master).toEqual(['Живое А'])
  })

  describe('формула суммы', () => {
    // [0] resolveMasterIds, [1] блокировка строки «до».
    async function saveOver(before: { amount: number; amountFormula: string | null }, over = {}) {
      const { db, capture } = makeWriteDb({
        selectResults: [[], [{ id: 'bk1', master: [], ...before }]],
        updateResults: [[{ id: 'bk1', master: [] }]],
      })
      vi.mocked(getDb).mockReturnValue(db)
      await updateBooking('bk1', makeBooking(over), null, null, ACTOR)
      return capture.sets[0].amountFormula
    }

    it('сохраняет прежнюю формулу, если ее не прислали и сумма та же', async () => {
      expect(await saveOver({ amount: 5000, amountFormula: '=2000+3000' })).toBe('=2000+3000')
    })

    it('сбрасывает формулу, если сумму поменяли вручную', async () => {
      expect(
        await saveOver({ amount: 5000, amountFormula: '=2000+3000' }, { amount: 6000 }),
      ).toBeNull()
    })

    it('пишет присланную формулу', async () => {
      expect(
        await saveOver(
          { amount: 5000, amountFormula: '=2000+3000' },
          { amountFormula: '=1000+4000' },
        ),
      ).toBe('=1000+4000')
    })
  })

  it('возвращает null (и пропускает junction), если ни одна запись не соответствует id', async () => {
    const { db, capture } = makeWriteDb({
      // Блокировка не нашла строку → update не выполняется.
      selectResults: [[{ id: 1, name: 'Мастер А' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const row = await updateBooking('missing', makeBooking(), null, null, ACTOR)
    expect(row).toBeNull()
    expect(capture.deletes).toBe(0)
    expect(capture.inserts).toHaveLength(0)
  })
})

describe('уведомления мастерам из транзакций записи', () => {
  // Вставки уведомлений узнаются по полю `type`: аудит и связи его не несут.
  const notificationInserts = (capture: WriteCapture) =>
    capture.inserts.filter(
      (v): v is Array<Record<string, unknown>> => Array.isArray(v) && v.some((r) => 'type' in r),
    )
  const account = (masterId: number, userId: string, role = 'employee') => ({
    masterId,
    userId,
    role,
  })

  const BEFORE = {
    id: 'bk1',
    name: 'Иван',
    car: 'Toyota Camry',
    service: 'Полировка',
    dateFrom: '2026-06-04',
    dateTo: null,
    timeFrom: '10:00',
    timeTo: null,
    amount: 5000,
    amountFormula: null,
    discount: 0,
    readiness: '',
    master: ['Мастер Б', 'Мастер В'],
  }

  it('новая запись: назначенному мастеру одно booking.assigned (критерий 1, 6k)', async () => {
    const { db, capture } = makeWriteDb({
      // resolveMasterIds; аккаунты мастеров — его аккаунт админский, назначил другой админ.
      selectResults: [[{ id: 1, name: 'Мастер А' }], [account(1, 'u-admin2', 'admin')]],
      // bookings, аудит, уведомления, junction.
      insertResults: [[{ id: 'bk1' }], [], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    expect(await insertBooking(makeBooking(), { ...META, actor: ACTOR })).toBe(true)
    expect(notificationInserts(capture)).toEqual([
      [
        {
          userId: 'u-admin2',
          type: 'booking.assigned',
          title: 'У вас новая запись',
          body: '04.06, 10:00 · Иван · Toyota Camry · Полировка',
          pushBody: '04.06, 10:00 · Toyota Camry · Полировка',
          link: '/bookings?booking=bk1',
        },
      ],
    ])
  })

  it('booker записал сам себя — уведомлений нет (6a)', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [account(1, 'u-booker', 'booker')]],
      insertResults: [[{ id: 'bk1' }], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    const actor = { id: 'u-booker', login: 'booker', name: '' }
    await insertBooking(makeBooking(), { ...META, actor })
    expect(notificationInserts(capture)).toEqual([])
  })

  it('повтор с тем же ключом идемпотентности уведомлений не создает (6e)', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [account(1, 'uA')]],
      // onConflictDoNothing ничего не вставил.
      insertResults: [[]],
    })
    vi.mocked(getDb).mockReturnValue(db)

    expect(await insertBooking(makeBooking(), { ...META, actor: ACTOR })).toBe(false)
    expect(notificationInserts(capture)).toEqual([])
  })

  it('без актора (seed-скрипты) уведомлений нет', async () => {
    const { db, capture } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [account(1, 'uA')]],
      insertResults: [[{ id: 'bk1' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await insertBooking(makeBooking(), META)
    expect(notificationInserts(capture)).toEqual([])
  })

  it('сбой уведомлений не отменяет запись и пишет notification.insert_failed (6g)', async () => {
    const { db } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [account(1, 'uA')]],
      insertResults: [[{ id: 'bk1' }], [], new Error('notifications down'), []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    expect(await insertBooking(makeBooking(), { ...META, actor: ACTOR })).toBe(true)
    expect(vi.mocked(baseLogger.warn)).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'notification.insert_failed' }),
      expect.any(String),
    )
  })

  it('правка: добавлен A, снят Б, перенесена дата, В остался (6b)', async () => {
    const after = { ...BEFORE, master: ['Мастер А', 'Мастер В'], dateFrom: '2026-06-05' }
    const { db, capture } = makeWriteDb({
      selectResults: [
        // resolveMasterIds новых имен.
        [
          { id: 1, name: 'Мастер А' },
          { id: 3, name: 'Мастер В' },
        ],
        [BEFORE],
        // Связи «было» по id, затем имена снимка.
        [{ masterId: 2 }, { masterId: 3 }],
        [{ id: 2 }, { id: 3 }],
        [account(1, 'uA'), account(2, 'uB'), account(3, 'uC')],
      ],
      updateResults: [[after]],
      // аудит, уведомления, junction.
      insertResults: [[], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking(
      'bk1',
      makeBooking({ master: ['Мастер А', 'Мастер В'], dateFrom: '05.06.2026' }),
      null,
      null,
      ACTOR,
    )
    const [rows] = notificationInserts(capture)
    expect(rows!.map((r) => [r.userId, r.type])).toEqual([
      ['uA', 'booking.assigned'],
      ['uB', 'booking.unassigned'],
      ['uC', 'booking.changed'],
    ])
  })

  it('правка только суммы или готовности уведомлений не создает (критерий 2)', async () => {
    const after = { ...BEFORE, amount: 7000, readiness: 'Выдана' }
    const { db, capture } = makeWriteDb({
      selectResults: [
        [
          { id: 2, name: 'Мастер Б' },
          { id: 3, name: 'Мастер В' },
        ],
        [BEFORE],
        [{ masterId: 2 }, { masterId: 3 }],
        [{ id: 2 }, { id: 3 }],
        [account(2, 'uB'), account(3, 'uC')],
      ],
      updateResults: [[after]],
      insertResults: [[], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking(
      'bk1',
      makeBooking({ master: ['Мастер Б', 'Мастер В'], amount: 7000 }),
      null,
      null,
      ACTOR,
    )
    expect(notificationInserts(capture)).toEqual([])
  })

  it('после переименования мастера правка не дает ни assigned, ни unassigned (6c)', async () => {
    // В снимке старое имя, связь по id та же, новое имя резолвится в тот же id.
    const before = { ...BEFORE, master: ['Старое имя'] }
    const after = { ...before, master: ['Новое имя'], dateFrom: '2026-06-05' }
    const { db, capture } = makeWriteDb({
      selectResults: [
        [{ id: 2, name: 'Новое имя' }],
        [before],
        [{ masterId: 2 }],
        // Старое имя уже ни во что не резолвится.
        [],
        [account(2, 'uB')],
      ],
      updateResults: [[after]],
      insertResults: [[], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking(
      'bk1',
      makeBooking({ master: ['Новое имя'], dateFrom: '05.06.2026' }),
      null,
      null,
      ACTOR,
    )
    const [rows] = notificationInserts(capture)
    expect(rows!.map((r) => r.type)).toEqual(['booking.changed'])
  })

  it('старая запись без связей: «было» берется по снимку имен', async () => {
    const after = { ...BEFORE, master: ['Мастер В'] }
    const { db, capture } = makeWriteDb({
      selectResults: [
        [{ id: 3, name: 'Мастер В' }],
        [BEFORE],
        // Связей нет → поиск по снимку ['Мастер Б', 'Мастер В'].
        [],
        [{ id: 2 }, { id: 3 }],
        [account(2, 'uB'), account(3, 'uC')],
      ],
      updateResults: [[after]],
      insertResults: [[], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking('bk1', makeBooking({ master: ['Мастер В'] }), null, null, ACTOR)
    const [rows] = notificationInserts(capture)
    expect(rows!.map((r) => [r.userId, r.type])).toEqual([['uB', 'booking.unassigned']])
  })

  it('частичные связи: «было» дополняется именами снимка, ложного assigned нет', async () => {
    // Связь есть только у Б; В в снимке, но его имя когда-то не нашлось.
    const after = { ...BEFORE, dateFrom: '2026-06-05' }
    const { db, capture } = makeWriteDb({
      selectResults: [
        [
          { id: 2, name: 'Мастер Б' },
          { id: 3, name: 'Мастер В' },
        ],
        [BEFORE],
        [{ masterId: 2 }],
        [{ id: 2 }, { id: 3 }],
        [account(2, 'uB'), account(3, 'uC')],
      ],
      updateResults: [[after]],
      insertResults: [[], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking(
      'bk1',
      makeBooking({ master: ['Мастер Б', 'Мастер В'], dateFrom: '05.06.2026' }),
      null,
      null,
      ACTOR,
    )
    const [rows] = notificationInserts(capture)
    expect(rows!.map((r) => [r.userId, r.type])).toEqual([
      ['uB', 'booking.changed'],
      ['uC', 'booking.changed'],
    ])
  })

  it('связи переписываются внутри транзакции правки, после чтения «было»', async () => {
    const after = { ...BEFORE, master: ['Мастер А'] }
    const { db } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], [BEFORE], [{ masterId: 2 }], [], []],
      updateResults: [[after]],
      insertResults: [[], [], []],
    })
    // Следим, на какой глубине транзакций идут запросы к связям: под блокировкой строки
    // следующая правка должна увидеть уже новые связи, а не устаревшие.
    const events: string[] = []
    let depth = 0
    const fake = db as unknown as Record<string, (...a: unknown[]) => unknown>
    const { transaction, select, delete: del } = fake
    fake.transaction = async (fn: unknown) => {
      depth++
      try {
        return await transaction!(fn)
      } finally {
        depth--
      }
    }
    fake.select = (...a: unknown[]) => {
      events.push(`select@${depth}`)
      return select!(...a)
    }
    fake.delete = (...a: unknown[]) => {
      events.push(`delete@${depth}`)
      return del!(...a)
    }
    vi.mocked(getDb).mockReturnValue(db)

    await updateBooking('bk1', makeBooking({ master: ['Мастер А'] }), null, null, ACTOR)
    const linksDelete = events.indexOf('delete@2')
    expect(linksDelete).toBeGreaterThan(-1)
    // Чтение связей «было» (точка сохранения уведомлений) идет до их перезаписи.
    expect(events.slice(0, linksDelete)).toContain('select@2')
    expect(events.filter((e) => e.startsWith('delete')).every((e) => e !== 'delete@0')).toBe(true)
  })

  it('удаление: снятому мастеру booking.unassigned (критерий 3)', async () => {
    const { db, capture } = makeWriteDb({
      // Блокировка, связи, строки услуг, аккаунты.
      selectResults: [
        [
          {
            ...BEFORE,
            createdAt: new Date('2026-06-01T00:00:00Z'),
            updatedAt: new Date('2026-06-02T00:00:00Z'),
          },
        ],
        [{ masterId: 2, position: 0 }],
        [],
        [{ id: 2 }],
        [account(2, 'uB')],
      ],
      deleteResults: [[]],
      insertResults: [[], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    expect(await deleteBooking('bk1', ACTOR)).toBe(true)
    // Из JSON он вернулся бы строкой, и восстановление упало бы на вставке.
    const audit = capture.inserts.find((v) => 'snapshot' in v)
    expect(audit).toHaveProperty('snapshot.booking.createdAt')
    expect(audit).not.toHaveProperty('snapshot.booking.updatedAt')
    expect(notificationInserts(capture)).toMatchObject([
      [{ userId: 'uB', type: 'booking.unassigned', title: 'Запись отменили', link: '/bookings' }],
    ])
  })

  function restoreDb(accounts: unknown[]) {
    const snapshot = {
      booking: {
        ...BEFORE,
        idempotencyKey: 'k1',
        clientId: null,
        carId: null,
        responsibleId: null,
        createdAt: '2026-06-01T00:00:00.000Z',
      },
      masters: [{ masterId: 2, position: 0 }],
      services: [],
    }
    return makeWriteDb({
      // Снимок, живые мастера, имена снимка, аккаунты.
      selectResults: [[{ snapshot }], [{ id: 2 }], [{ id: 2 }], accounts],
      // bookings, связи, аудит, уведомления.
      insertResults: [[{ ...snapshot.booking, createdAt: new Date() }], [], [], []],
    })
  }

  it('восстановление: мастеру booking.assigned (критерий 3)', async () => {
    const { db, capture } = restoreDb([account(2, 'uB')])
    vi.mocked(getDb).mockReturnValue(db)

    const result = await restoreBooking('bk1', ACTOR)
    expect(result.ok).toBe(true)
    expect(notificationInserts(capture)).toMatchObject([
      [{ userId: 'uB', type: 'booking.assigned', title: 'Отмененную запись вернули' }],
    ])
  })

  it('восстановление, когда мастер архивирован или отвязан: без уведомления, restore успешен (6d)', async () => {
    const { db, capture } = restoreDb([])
    vi.mocked(getDb).mockReturnValue(db)

    const result = await restoreBooking('bk1', ACTOR)
    expect(result.ok).toBe(true)
    expect(notificationInserts(capture)).toEqual([])
  })
})

describe('миграция 0017: ссылка car_id', () => {
  const sql = readFileSync(
    resolve(import.meta.dirname, '../drizzle/0017_curvy_saracen.sql'),
    'utf-8',
  )

  it('добавляет nullable-колонку car_id', () => {
    expect(sql).toMatch(/ADD COLUMN "car_id" uuid;/)
  })

  it('обнуляет car_id при удалении машины, чтобы строка со снимком пережила обычное редактирование клиента', () => {
    expect(sql).toMatch(/bookings_car_id_client_cars_id_fk[\s\S]*?ON DELETE set null/)
  })

  it('индексирует car_id для будущего чтения записей по машине', () => {
    expect(sql).toMatch(/CREATE INDEX "bookings_car_id_idx" ON "bookings"[\s\S]*?"car_id"/)
  })
})

describe('миграция 0016: семантика onDelete', () => {
  const sql = readFileSync(
    resolve(import.meta.dirname, '../drizzle/0016_first_penance.sql'),
    'utf-8',
  )

  it('каскадирует оба FK junction, чтобы удаления подчищали id-ссылки', () => {
    expect(sql).toMatch(/booking_masters_booking_id_bookings_id_fk[\s\S]*?ON DELETE cascade/)
    expect(sql).toMatch(/booking_masters_master_id_masters_id_fk[\s\S]*?ON DELETE cascade/)
  })

  it('обнуляет responsible_id при удалении мастера, чтобы строка со снимком сохранилась', () => {
    expect(sql).toMatch(/bookings_responsible_id_masters_id_fk[\s\S]*?ON DELETE set null/)
  })

  it('задает junction составной первичный ключ', () => {
    expect(sql).toContain('PRIMARY KEY("booking_id","master_id")')
  })

  it('содержит колонку position, чтобы сторона чтения могла привязать актуальное имя к слоту', () => {
    expect(sql).toMatch(/"position" smallint DEFAULT 0 NOT NULL/)
  })
})

describe('backfillMasterIds', () => {
  // Фейк tagged template: записывает каждый запрос (с плейсхолдерами `?`) и резолвится
  // в следующий результат из очереди, дополненный `.count` в стиле postgres-js, чтобы
  // скрипт мог прочитать число затронутых строк.
  function fakeSql(results: unknown[][]) {
    const calls: string[] = []
    let i = 0
    const withCount = (rows: unknown[]) => Object.assign([...rows], { count: rows.length })
    const tag = (strings: TemplateStringsArray, ..._args: unknown[]) => {
      calls.push(strings.join('?').replace(/\s+/g, ' ').trim())
      return Promise.resolve(withCount(results[i++] ?? []))
    }
    return { tag, calls }
  }

  async function importBackfill() {
    return import('../scripts/backfill-master-ids.js')
  }

  it('выполняет идемпотентные запросы: нормализация split + junction с ON CONFLICT DO NOTHING + update ответственного с WHERE-null', async () => {
    const { backfillMasterIds } = await importBackfill()
    // 5 запросов: нормализация split, insert в junction, update ответственного, 2 диагностических select несопоставленных.
    const { tag, calls } = fakeSql([[], [], [], [], []])

    await backfillMasterIds(tag as never)

    expect(calls).toHaveLength(5)
    // Нормализация идет первой, чтобы junction/обогащение видели одно имя на слот.
    expect(calls[0]).toContain('UPDATE bookings')
    expect(calls[0]).toContain('string_to_array')
    expect(calls[0]).toContain('IS DISTINCT FROM')
    expect(calls[1]).toContain('INSERT INTO booking_masters')
    expect(calls[1]).toContain('ON CONFLICT (booking_id, master_id) DO NOTHING')
    expect(calls[2]).toContain('UPDATE bookings')
    expect(calls[2]).toContain('responsible_id IS NULL')
  })

  it('сообщает число нормализованных/сопоставленных и несопоставленные имена', async () => {
    const { backfillMasterIds } = await importBackfill()
    const { tag } = fakeSql([
      [{}, {}], // нормализовано 2 массива мастеров
      [{}, {}, {}], // вставлено 3 связи junction
      [{}], // привязан 1 ответственный
      [{ name: 'Призрак' }], // несопоставленный мастер
      [], // нет несопоставленных ответственных
    ])

    const res = await backfillMasterIds(tag as never)
    expect(res.arraysNormalized).toBe(2)
    expect(res.linksInserted).toBe(3)
    expect(res.responsibleLinked).toBe(1)
    expect(res.unmatchedMasters).toEqual(['Призрак'])
    expect(res.unmatchedResponsible).toEqual([])
  })

  it('идемпотентен: повторный запуск выполняет те же самые запросы', async () => {
    const { backfillMasterIds } = await importBackfill()
    const first = fakeSql([[], [], [], [], []])
    const second = fakeSql([[], [], [], [], []])

    await backfillMasterIds(first.tag as never)
    await backfillMasterIds(second.tag as never)

    expect(second.calls).toEqual(first.calls)
  })
})

describe('backfillCarIds', () => {
  // Тот же фейк tagged template, что и в backfillMasterIds: записывает запросы
  // (с плейсхолдерами `?`) и резолвится в следующий результат из очереди с `.count`
  // в стиле postgres-js.
  function fakeSql(results: unknown[][]) {
    const calls: string[] = []
    let i = 0
    const withCount = (rows: unknown[]) => Object.assign([...rows], { count: rows.length })
    const tag = (strings: TemplateStringsArray, ..._args: unknown[]) => {
      calls.push(strings.join('?').replace(/\s+/g, ' ').trim())
      return Promise.resolve(withCount(results[i++] ?? []))
    }
    return { tag, calls }
  }

  async function importBackfill() {
    return import('../scripts/backfill-car-ids.js')
  }

  it('выполняет идемпотентный UPDATE (car_id IS NULL, join по нормализованному ключу в пределах клиента) + SELECT остатка', async () => {
    const { backfillCarIds } = await importBackfill()
    const { tag, calls } = fakeSql([[], [{ count: 0 }]])

    await backfillCarIds(tag as never)

    expect(calls).toHaveLength(2)
    // UPDATE связи: join по нормализованному ключу, тот же клиент, только строки с NULL.
    expect(calls[0]).toContain('UPDATE bookings')
    expect(calls[0]).toContain('SET car_id')
    expect(calls[0]).toContain('cc.client_id = bb.client_id')
    expect(calls[0]).toContain('regexp_replace')
    expect(calls[0]).toContain('DISTINCT ON (bb.id)')
    expect(calls[0]).toContain('bb.car_id IS NULL')
    expect(calls[0]).toContain('b.car_id IS NULL')
    // Диагностический подсчет только читает.
    expect(calls[1]).toContain('SELECT count(*)')
    expect(calls[1]).toContain('b.car_id IS NULL')
  })

  it('сообщает число привязанных и еще доступных для привязки', async () => {
    const { backfillCarIds } = await importBackfill()
    // UPDATE привязал 2 строки; 3 еще можно привязать, но они не привязаны.
    const { tag } = fakeSql([[{}, {}], [{ count: 3 }]])

    const res = await backfillCarIds(tag as never)
    expect(res.linked).toBe(2)
    expect(res.remainingLinkable).toBe(3)
  })

  it('идемпотентен: повторный запуск выполняет те же самые запросы', async () => {
    const { backfillCarIds } = await importBackfill()
    const first = fakeSql([[], [{ count: 0 }]])
    const second = fakeSql([[], [{ count: 0 }]])

    await backfillCarIds(first.tag as never)
    await backfillCarIds(second.tag as never)

    expect(second.calls).toEqual(first.calls)
  })
})

describe('общий чат из транзакций записи', () => {
  const ROW = {
    id: 'bk1',
    name: 'Иван',
    phone: '+79990000000',
    car: 'Toyota Camry',
    service: 'Полировка',
    dateFrom: '2026-06-04',
    dateTo: null,
    timeFrom: '10:00',
    timeTo: null,
    amount: 5000,
    amountFormula: null,
    discount: 0,
    readiness: 'В работе',
    master: ['Мастер Б'],
    responsible: 'Мастер Б',
    createdAt: new Date('2026-06-01T00:00:00Z'),
  }

  // Текст, который мутация отдала бы в outbox.
  const built = () => {
    const build = vi.mocked(insertTeamChatMessage).mock.calls[0]![1]
    return build()
  }

  afterEach(() => {
    vi.mocked(insertTeamChatMessage).mockClear()
    vi.mocked(deliverTeamChatMessages).mockClear()
  })

  it('новая запись: сообщение без имени клиента и сумм, после коммита — доставка', async () => {
    const row = { id: 1, text: 'x', createdAt: new Date(), claimedAt: null }
    vi.mocked(insertTeamChatMessage).mockResolvedValueOnce([row])
    const { db } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], []],
      insertResults: [[{ id: 'bk1' }], [], [], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await insertBooking(makeBooking(), { ...META, actor: ACTOR })
    const msg = built()
    expect(msg?.title).toBe('Новая запись')
    expect(msg?.lines.slice(0, 4)).toEqual([
      '📅 04.06',
      '⏰ 10:00',
      '🚗 Toyota Camry',
      '📯 Полировка',
    ])
    expect(JSON.stringify(msg)).not.toMatch(/Иван|5000|\+7/)
    expect(vi.mocked(deliverTeamChatMessages)).toHaveBeenCalledWith([row])
  })

  it('без актора (seed-скрипты) в группу ничего', async () => {
    const { db } = makeWriteDb({
      selectResults: [[{ id: 1, name: 'Мастер А' }], []],
      insertResults: [[{ id: 'bk1' }], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await insertBooking(makeBooking(), META)
    expect(vi.mocked(insertTeamChatMessage)).not.toHaveBeenCalled()
  })

  it('удаление: «Запись удалена» с автором', async () => {
    const { db } = makeWriteDb({
      selectResults: [[ROW], [], [], [], []],
      deleteResults: [[]],
      insertResults: [[], []],
    })
    vi.mocked(getDb).mockReturnValue(db)

    await deleteBooking('bk1', ACTOR)
    const msg = built()
    expect(msg?.title).toBe('Запись удалена')
    expect(msg?.lines.at(-1)).toBe(`🧑‍💻 ${ACTOR.name || ACTOR.login}`)
  })
})
