export function parseDdmmyyyy(s: string): Date {
  const parts = s.split('.')
  if (parts.length !== 3) throw new Error('Invalid DD.MM.YYYY: ' + s)

  const d = Number.parseInt(parts[0]!, 10)
  const m = Number.parseInt(parts[1]!, 10)
  const y = Number.parseInt(parts[2]!, 10)

  if (Number.isNaN(d) || Number.isNaN(m) || Number.isNaN(y))
    throw new Error('Invalid DD.MM.YYYY: ' + s)

  const date = new Date(Date.UTC(y, m - 1, d))

  // Проверка границ через обратное форматирование: если дата перекатилась, части не совпадут
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    throw new Error('Invalid DD.MM.YYYY: ' + s)
  }

  return date
}

export function formatDdmmyyyy(d: Date): string {
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const yyyy = String(d.getUTCFullYear())
  return `${dd}.${mm}.${yyyy}`
}

/** Переводит валидную строку `DD.MM.YYYY` в ISO `YYYY-MM-DD`, который ждет колонка
 * Postgres типа `date`. Сначала проверяет через parseDdmmyyyy, чтобы кривой ввод
 * бросал ошибку, а не молча давал битую ISO-строку. Не зависит от часового пояса:
 * работает с частями строки, а не с Date в локальном времени. */
export function ddmmyyyyToIso(s: string): string {
  parseDdmmyyyy(s)
  const [dd, mm, yyyy] = s.split('.')
  return `${yyyy}-${mm}-${dd}`
}

// Арифметика в UTC над значением «только дата»: никакой переход на летнее время
// не сдвинет его через границу дня.
export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10)
}
