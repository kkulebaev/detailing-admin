import type { BookingApiResult } from '@detailing-admin/shared/api'

const TTL_MS = 5 * 60 * 1000

interface Entry {
  at: number
  result: BookingApiResult
}

const cache = new Map<string, Entry>()

function sweep(): void {
  const now = Date.now()
  for (const [key, entry] of cache) {
    if (now - entry.at > TTL_MS) {
      cache.delete(key)
    }
  }
}

export function get(key: string): BookingApiResult | undefined {
  sweep()
  return cache.get(key)?.result
}

export function set(key: string, result: BookingApiResult): void {
  cache.set(key, { at: Date.now(), result })
}

/** Удаляет ключ из кэша. Подчеркивание в конце имени — потому что `delete` зарезервировано. */
export function delete_(key: string): void {
  cache.delete(key)
}

const locks = new Map<string, Promise<void>>()

/** Выполняет `fn` с одним ключом строго по очереди. */
export async function withKeyLock(key: string, fn: () => Promise<void>): Promise<void> {
  const run = (locks.get(key) ?? Promise.resolve()).then(fn)
  const settled = run.catch(() => {})
  locks.set(key, settled)
  try {
    await run
  } finally {
    if (locks.get(key) === settled) locks.delete(key)
  }
}

/** Очищает кэш — только для тестов. */
export function _clearForTest(): void {
  cache.clear()
}
