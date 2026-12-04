import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../src/env.js', async () => ({
  env: {
    PORT: 3000,
    SPREADSHEET_ID: 'test-sheet-id',
    SHEET_NAME: 'Запись 2026',
    GOOGLE_SERVICE_ACCOUNT_JSON_B64: Buffer.from('{}').toString('base64'),
    ...(await import('./auth-env.js')).AUTH_ENV,
    WEB_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
  },
}))

vi.mock('../src/log.js', () => ({
  baseLogger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() },
}))

vi.mock('../src/boot.js', () => ({
  getBootState: vi.fn().mockReturnValue('ok'),
  getBootHeadersMismatch: vi.fn().mockReturnValue(null),
  getBootNotConfiguredMessage: vi.fn().mockReturnValue(null),
  isDbReady: vi.fn().mockReturnValue(true),
  init: vi.fn(),
  initDb: vi.fn(),
}))

vi.mock('../src/sheets.js', () => ({
  appendBooking: vi.fn(),
  verifyHeaders: vi.fn(),
  _setClientForTest: vi.fn(),
}))

vi.mock('../src/notifications/team-chat.js', () => ({
  createTeamChatLinkToken: vi.fn(),
  getTeamChat: vi.fn(),
  unlinkTeamChat: vi.fn(),
  leaveTeamChat: vi.fn(),
  linkTeamChatByToken: vi.fn(),
  deleteExpiredTeamChatLinkTokens: vi.fn(),
}))

import { createApp } from '../src/server.js'
import { isDbReady } from '../src/boot.js'
import {
  createTeamChatLinkToken,
  getTeamChat,
  leaveTeamChat,
  unlinkTeamChat,
} from '../src/notifications/team-chat.js'
import { _setBotUsernameForTest } from '../src/notifications/telegram-poller.js'
import { adminCookie, bookerCookie, employeeCookie } from './auth-helpers.js'

describe('/api/team-chat', () => {
  let app: ReturnType<typeof createApp>

  beforeEach(() => {
    app = createApp()
    _setBotUsernameForTest('dazzle_bot')
    vi.mocked(isDbReady).mockReturnValue(true)
    for (const fn of [createTeamChatLinkToken, getTeamChat, unlinkTeamChat, leaveTeamChat]) {
      vi.mocked(fn).mockReset()
    }
  })

  const call = (method: string, path: string, cookie: string) =>
    app.request(`/api/team-chat${path}`, { method, headers: { Cookie: cookie } })

  it('без сессии → 401', async () => {
    expect((await call('GET', '', '')).status).toBe(401)
    expect((await call('POST', '/link', '')).status).toBe(401)
    expect((await call('DELETE', '', '')).status).toBe(401)
  })

  it.each([
    ['booker', bookerCookie],
    ['employee', employeeCookie],
  ])('%s → 403 на все методы', async (_role, cookie) => {
    for (const [method, path] of [
      ['GET', ''],
      ['POST', '/link'],
      ['DELETE', ''],
    ] as const) {
      expect((await call(method, path, await cookie())).status).toBe(403)
    }
    expect(vi.mocked(createTeamChatLinkToken)).not.toHaveBeenCalled()
    expect(vi.mocked(unlinkTeamChat)).not.toHaveBeenCalled()
  })

  it('статус: подключенная группа без chat id', async () => {
    vi.mocked(getTeamChat).mockResolvedValue({
      chatId: '-100500',
      title: 'Студия',
      linkedAt: new Date('2026-12-04T09:00:00.000Z'),
      linkedByName: 'Анна',
    })
    const res = await call('GET', '', await adminCookie())
    const body = await res.json()
    expect(body).toEqual({
      ok: true,
      chat: { title: 'Студия', linkedAt: '2026-12-04T09:00:00.000Z', linkedByName: 'Анна' },
      botAvailable: true,
    })
    expect(JSON.stringify(body)).not.toContain('-100500')
  })

  it('статус: группы нет, бот недоступен', async () => {
    _setBotUsernameForTest(null)
    vi.mocked(getTeamChat).mockResolvedValue(null)
    const res = await call('GET', '', await adminCookie())
    expect(await res.json()).toEqual({ ok: true, chat: null, botAvailable: false })
  })

  it('ссылка — startgroup с токеном, выданным админу', async () => {
    vi.mocked(createTeamChatLinkToken).mockResolvedValue('tok_123-abc')
    const res = await call('POST', '/link', await adminCookie())
    expect(await res.json()).toEqual({
      ok: true,
      url: 'https://t.me/dazzle_bot?startgroup=tok_123-abc',
    })
    expect(vi.mocked(createTeamChatLinkToken)).toHaveBeenCalledWith('u-admin')
  })

  it('без бота ссылку не выдает и токен не создает', async () => {
    _setBotUsernameForTest(null)
    const res = await call('POST', '/link', await adminCookie())
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ ok: false, error: 'bot_unavailable' })
    expect(vi.mocked(createTeamChatLinkToken)).not.toHaveBeenCalled()
  })

  it('отключение прощается с группой и выводит из нее бота', async () => {
    vi.mocked(unlinkTeamChat).mockResolvedValue('-100500')
    const res = await call('DELETE', '', await adminCookie())
    expect(await res.json()).toEqual({ ok: true })
    expect(vi.mocked(leaveTeamChat)).toHaveBeenCalledWith(
      '-100500',
      'Уведомления о записях отключены',
    )
  })

  it('отключение без группы — успех без обращения к Telegram', async () => {
    vi.mocked(unlinkTeamChat).mockResolvedValue(null)
    expect(await (await call('DELETE', '', await adminCookie())).json()).toEqual({ ok: true })
    expect(vi.mocked(leaveTeamChat)).not.toHaveBeenCalled()
  })

  it('сбой базы → 500', async () => {
    vi.mocked(getTeamChat).mockRejectedValue(new Error('db down'))
    expect((await call('GET', '', await adminCookie())).status).toBe(500)
  })

  it.each([
    ['GET', ''],
    ['POST', '/link'],
    ['DELETE', ''],
  ])('%s %s без базы → 503', async (method, path) => {
    vi.mocked(isDbReady).mockReturnValue(false)
    const res = await call(method, path, await adminCookie())
    expect(res.status).toBe(503)
    expect((await res.json()).error).toBe('unavailable')
  })
})
