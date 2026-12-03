// Общие хелперы для route-тестов, которым нужно пройти auth-гарды. Фабрика
// `vi.mock('../src/env.js')` такого теста подмешивает AUTH_ENV из ./auth-env.js.
import { signToken, type AuthTokenClaims } from '../src/auth/jwt.js'
import { AUTH_COOKIE_NAME } from '../src/auth/cookie.js'

async function cookieFor(claims: AuthTokenClaims): Promise<string> {
  const token = await signToken(claims)
  return `${AUTH_COOKIE_NAME}=${token}`
}

export function adminCookie(over: Partial<AuthTokenClaims> = {}): Promise<string> {
  return cookieFor({
    sub: 'u-admin',
    login: 'admin',
    role: 'admin',
    firstName: '',
    lastName: '',
    pwdChangedAt: 0,
    remember: false,
    ...over,
  })
}

export function bookerCookie(over: Partial<AuthTokenClaims> = {}): Promise<string> {
  return cookieFor({
    sub: 'u-booker',
    login: 'booker',
    role: 'booker',
    firstName: '',
    lastName: '',
    pwdChangedAt: 0,
    remember: false,
    ...over,
  })
}

export function employeeCookie(over: Partial<AuthTokenClaims> = {}): Promise<string> {
  return cookieFor({
    sub: 'u-emp',
    login: 'emp',
    role: 'employee',
    firstName: '',
    lastName: '',
    pwdChangedAt: 0,
    remember: false,
    ...over,
  })
}
