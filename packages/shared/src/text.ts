// Postgres не хранит NUL в тексте и отвечает на него ошибкой запроса.
export function hasNoNul(s: string): boolean {
  return !s.includes('\0')
}

export const NUL_ERROR = 'Недопустимый символ в тексте'
