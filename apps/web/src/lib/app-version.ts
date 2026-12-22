// Коммит приходит из Railway при сборке образа; локально его нет, и версии тоже.
export function formatAppVersion(commit?: string, builtAt?: string): string | null {
  if (!commit) return null
  const short = commit.slice(0, 7)
  const date = builtAt ? new Date(builtAt) : null
  if (!date || Number.isNaN(date.getTime())) return short
  const day = date.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  return `${short} · ${day}`
}

export const appVersion =
  formatAppVersion(import.meta.env.VITE_COMMIT_SHA, import.meta.env.VITE_BUILT_AT) ??
  (import.meta.env.DEV ? 'для разработки' : 'неизвестна')
