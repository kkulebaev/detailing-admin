import { minutesToHours } from '@detailing-admin/shared'

// Минуты → короткая подпись часов ("7,5", "8"), с десятичной запятой ru-RU.
export function formatHours(minutes: number): string {
  return minutesToHours(minutes).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
}

// Сколько стоит запись часов: минуты × ставка / 60, намеренно БЕЗ округления по
// строке. Итог месяца округляется один раз (salaryFromMinutesRateSum), поэтому
// при округлении каждой строки сумма строк разошлась бы с «За часы» мастера.
// Дробь видна только в одном случае — четверть часа при нечетной ставке;
// ru-RU выводит ее через запятую.
export function formatEntryAmount(minutes: number, rate: number): string {
  return ((minutes * rate) / 60).toLocaleString('ru-RU', { maximumFractionDigits: 2 })
}
