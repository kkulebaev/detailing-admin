import type { UserPublic } from '@detailing-admin/shared'

// Имя, когда пользователь его заполнил; иначе логин — для аккаунтов, заведенных до
// появления имен (пустые firstName/lastName).
export function userName(user: UserPublic): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.login
}
