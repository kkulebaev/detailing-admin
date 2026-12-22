import { and, asc, eq, gte, inArray, lte, notInArray, or, sql } from 'drizzle-orm'
import {
  isoDaysBetween,
  type MasterDayBookings,
  type MasterSchedule,
  type ScheduleDayInput,
} from '@detailing-admin/shared'
import { NON_VISIT_READINESS } from './analytics.js'
import type { Tx } from './audit.js'
import { getDb, type Db } from './client.js'
import { bookingMasters, bookings, masterSchedule, masters } from './schema.js'
import { closedWorkingDates } from './studio-hours.js'

export class ScheduleError extends Error {
  constructor(
    public readonly code: 'not_found' | 'studio_closed',
    // Для studio_closed: рабочие дни, выпавшие на выходные студии.
    public readonly dates: string[] = [],
  ) {
    super(code)
    this.name = 'ScheduleError'
  }
}

// Архивные мастера исключены, как и в GET /api/masters: график читают все роли,
// а архивного мастера нет ни в одном пикере.
export async function listSchedule(from: string, to: string): Promise<MasterSchedule[]> {
  const db = getDb()
  const rows = await db
    .select({ masterId: masterSchedule.masterId, workDate: masterSchedule.workDate })
    .from(masterSchedule)
    .innerJoin(masters, eq(masters.id, masterSchedule.masterId))
    .where(
      and(
        eq(masters.archived, false),
        gte(masterSchedule.workDate, from),
        lte(masterSchedule.workDate, to),
      ),
    )
    .orderBy(asc(masterSchedule.masterId), asc(masterSchedule.workDate))

  const byMaster = new Map<number, string[]>()
  for (const r of rows) {
    const dates = byMaster.get(r.masterId)
    if (dates) dates.push(r.workDate)
    else byMaster.set(r.masterId, [r.workDate])
  }
  return [...byMaster].map(([masterId, dates]) => ({ masterId, dates }))
}

export interface ScheduleBookingRow {
  id: string
  masterId: number
  dateFrom: string
  dateTo: string | null
  timeFrom: string
  timeTo: string | null
  car: string
  service: string
}

// Многодневная запись занимает мастера каждый свой день, но только в пределах
// запрошенного периода. Порядок записей внутри дня — порядок `rows`.
export function groupBookingsByDay(
  rows: readonly ScheduleBookingRow[],
  from: string,
  to: string,
): MasterDayBookings[] {
  const byCell = new Map<string, MasterDayBookings>()
  for (const r of rows) {
    const start = r.dateFrom > from ? r.dateFrom : from
    const last = r.dateTo ?? r.dateFrom
    const end = last < to ? last : to
    for (const date of isoDaysBetween(start, end)) {
      const key = `${r.masterId}|${date}`
      let cell = byCell.get(key)
      if (!cell) {
        cell = { masterId: r.masterId, date, bookings: [] }
        byCell.set(key, cell)
      }
      cell.bookings.push({
        id: r.id,
        timeFrom: r.timeFrom,
        timeTo: r.timeTo,
        car: r.car,
        service: r.service,
      })
    }
  }
  return [...byCell.values()].toSorted(
    (a, b) => a.masterId - b.masterId || a.date.localeCompare(b.date),
  )
}

// Только по связям booking_masters: у старых записей без связей их восстанавливает
// backfill:master-ids. Архивные мастера исключены, как в listSchedule.
export function buildScheduleBookingsQuery(db: Db, from: string, to: string) {
  return db
    .select({
      id: bookings.id,
      masterId: bookingMasters.masterId,
      dateFrom: bookings.dateFrom,
      dateTo: bookings.dateTo,
      timeFrom: bookings.timeFrom,
      timeTo: bookings.timeTo,
      car: bookings.car,
      service: bookings.service,
    })
    .from(bookingMasters)
    .innerJoin(bookings, eq(bookings.id, bookingMasters.bookingId))
    .innerJoin(masters, eq(masters.id, bookingMasters.masterId))
    .where(
      and(
        eq(masters.archived, false),
        notInArray(bookings.readiness, [...NON_VISIT_READINESS]),
        lte(bookings.dateFrom, to),
        gte(sql`coalesce(${bookings.dateTo}, ${bookings.dateFrom})`, from),
      ),
    )
    .orderBy(asc(bookings.timeFrom), asc(bookings.createdAt))
}

export async function listScheduleBookings(from: string, to: string): Promise<MasterDayBookings[]> {
  return groupBookingsByDay(await buildScheduleBookingsQuery(getDb(), from, to), from, to)
}

// Все или ничего: если хоть один мастер архивный или не найден, не пишется ни один
// день. Идемпотентно — повтор того же сохранения ничего не меняет.
export async function setScheduleDays(days: readonly ScheduleDayInput[]): Promise<void> {
  await getDb().transaction((tx) => applyScheduleDays(tx, days))
}

// Без своей транзакции: одобрение заявки применяет дни в той же транзакции, что
// и смену статуса.
export async function applyScheduleDays(
  tx: Db | Tx,
  days: readonly ScheduleDayInput[],
): Promise<void> {
  const ids = [...new Set(days.map((d) => d.masterId))]
  const found = await tx
    .select({ id: masters.id })
    .from(masters)
    .where(and(inArray(masters.id, ids), eq(masters.archived, false)))
  if (found.length !== ids.length) throw new ScheduleError('not_found')

  // Снять день можно всегда: так убирают отметки, оставшиеся с прежнего режима.
  const closed = await closedWorkingDates(tx, days)
  if (closed.length > 0) throw new ScheduleError('studio_closed', [...new Set(closed)])

  const working = days.filter((d) => d.working)
  const off = days.filter((d) => !d.working)
  if (working.length > 0) {
    await tx
      .insert(masterSchedule)
      .values(working.map((d) => ({ masterId: d.masterId, workDate: d.date })))
      .onConflictDoNothing()
  }
  if (off.length > 0) {
    await tx
      .delete(masterSchedule)
      .where(
        or(
          ...off.map((d) =>
            and(eq(masterSchedule.masterId, d.masterId), eq(masterSchedule.workDate, d.date)),
          ),
        ),
      )
  }
}
