import { and, eq, inArray, sql } from 'drizzle-orm'
import { getDb } from './client.js'
import { mapConstraints } from './constraints.js'
import { masters, users, type Master } from './schema.js'

type MasterMutationError =
  | 'duplicate_name'
  | 'archived_name'
  | 'duplicate_user'
  | 'unknown_user'
  | 'not_found'
  | 'invalid_order'

export class MasterError extends Error {
  constructor(public readonly code: MasterMutationError) {
    super(code)
    this.name = 'MasterError'
  }
}

interface MasterInput {
  name: string
  userId: string
}

export async function listMasters(): Promise<Master[]> {
  const db = getDb()
  return db
    .select()
    .from(masters)
    .where(eq(masters.archived, false))
    .orderBy(masters.position, masters.id)
}

// Архивный мастер сохраняет UNIQUE-имя, но в приложении не виден, поэтому у такого
// конфликта свой код: «уже существует» указывало бы на строку, которую никто не видит.
async function assertNameFree(name: string, masterId?: number) {
  const db = getDb()
  const [duplicate] = await db
    .select({ id: masters.id, archived: masters.archived })
    .from(masters)
    .where(eq(masters.name, name))
    .limit(1)
  if (!duplicate || duplicate.id === masterId) return
  throw new MasterError(duplicate.archived ? 'archived_name' : 'duplicate_name')
}

// Пакетный best-effort резолвер name→id для id-связи запись↔мастер. Обрезает и
// дедуплицирует запрошенные имена, затем сопоставляет их с UNIQUE `masters.name`
// (точное совпадение). Ненайденного имени
// просто нет в map — так задумано, это не ошибка. Пустой ввод сразу возвращает результат.
export async function resolveMasterIds(names: string[]): Promise<Map<string, number>> {
  const wanted = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
  if (wanted.length === 0) return new Map()
  const db = getDb()
  const rows = await db
    .select({ id: masters.id, name: masters.name })
    .from(masters)
    .where(inArray(masters.name, wanted))
  return new Map(rows.map((r) => [r.name, r.id]))
}

export async function findMasterByUserId(userId: string): Promise<Master | undefined> {
  const db = getDb()
  // Архивный мастер сохраняет аккаунт, но вносить часы за него нельзя.
  const [row] = await db
    .select()
    .from(masters)
    .where(and(eq(masters.userId, userId), eq(masters.archived, false)))
    .limit(1)
  return row
}

// Проверяется заранее, чтобы маршрут ответил ошибкой поля / 409, а не невнятным 500,
// который иначе выдали бы FK или ограничение UNIQUE.
async function assertUserLinkable(userId: string | undefined, masterId?: number) {
  if (userId === undefined) return
  const db = getDb()
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)
  if (!user) throw new MasterError('unknown_user')
  const linked = await findMasterByUserId(userId)
  if (linked && linked.id !== masterId) throw new MasterError('duplicate_user')
}

// Следующая позиция в конце упорядоченного списка. При пустой таблице -1 + 1 = 0.
async function nextPosition(): Promise<number> {
  const db = getDb()
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${masters.position}), -1)` })
    .from(masters)
  return max + 1
}

const TAKEN = {
  masters_name_unique: () => new MasterError('duplicate_name'),
  masters_user_id_active_uq: () => new MasterError('duplicate_user'),
}

export async function createMaster(input: MasterInput): Promise<Master> {
  const db = getDb()
  await assertNameFree(input.name)
  await assertUserLinkable(input.userId)

  const position = await nextPosition()
  const [row] = await mapConstraints(
    db
      .insert(masters)
      .values({
        name: input.name,
        userId: input.userId,
        position,
      })
      .returning(),
    TAKEN,
  )
  return row
}

interface MasterPatch {
  name?: string
  userId?: string
}

export async function updateMaster(id: number, patch: MasterPatch): Promise<Master> {
  const db = getDb()

  if (patch.name !== undefined) await assertNameFree(patch.name, id)
  await assertUserLinkable(patch.userId, id)

  const [row] = await mapConstraints(
    db
      .update(masters)
      .set(patch)
      .where(and(eq(masters.id, id), eq(masters.archived, false)))
      .returning(),
    TAKEN,
  )
  if (!row) throw new MasterError('not_found')
  return row
}

// Мягкое удаление: записи, часы и выплаты должны и дальше указывать на эту строку.
// Аккаунт остается привязанным (колонка NOT NULL), но UNIQUE и findMasterByUserId
// учитывают только активных мастеров, так что «Мои часы» для него закрываются, а
// сам аккаунт можно привязать к другому мастеру.
export async function deleteMaster(id: number): Promise<void> {
  const db = getDb()
  const result = await db
    .update(masters)
    .set({ archived: true })
    .where(and(eq(masters.id, id), eq(masters.archived, false)))
    .returning({ id: masters.id })
  if (result.length === 0) throw new MasterError('not_found')
}

// Назначает плотные позиции 0..n-1 в заданном порядке. Присланный набор id должен
// совпадать с полным набором неархивных строк — частичный или чужой набор
// отклоняется без изменения таблицы, чтобы позиции не рассинхронизировались молча.
export async function reorderMasters(ids: number[]): Promise<Master[]> {
  const db = getDb()
  return db.transaction(async (tx) => {
    // Блокировка в одном порядке для всех: обновляя строки каждый в своем порядке, две
    // перестановки сразу взаимно заблокировались бы.
    const existing = await tx
      .select({ id: masters.id })
      .from(masters)
      .where(eq(masters.archived, false))
      .orderBy(masters.id)
      .for('update')
    const existingIds = new Set(existing.map((r) => r.id))
    const postedIds = new Set(ids)
    const sameSize = postedIds.size === ids.length && existingIds.size === postedIds.size
    const sameMembers = sameSize && ids.every((id) => existingIds.has(id))
    if (!sameMembers) throw new MasterError('invalid_order')

    for (let i = 0; i < ids.length; i++) {
      await tx.update(masters).set({ position: i }).where(eq(masters.id, ids[i]))
    }
    return tx
      .select()
      .from(masters)
      .where(eq(masters.archived, false))
      .orderBy(masters.position, masters.id)
  })
}
