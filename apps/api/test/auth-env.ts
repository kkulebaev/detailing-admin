// Подмешивается в фабрики `vi.mock('../src/env.js')` через динамический импорт. Модуль
// намеренно без импортов: src/auth/* сам импортирует env.js, и такой импорт из фабрики
// этого же мока замкнулся бы на себя.
export const AUTH_ENV = {
  JWT_SECRET: 'test-jwt-secret-at-least-32-chars-long',
  AUTH_COOKIE_SECURE: false,
  AUTH_COOKIE_SAMESITE: 'lax' as const,
  AUTH_TOKEN_TTL_SECONDS: 86400,
  AUTH_REMEMBER_TTL_SECONDS: 2592000,
}
