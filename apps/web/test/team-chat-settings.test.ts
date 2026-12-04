import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { toast } from 'vue-sonner'
import TeamChatSettings from '../src/components/TeamChatSettings.vue'
import {
  createTeamChatLink,
  fetchTeamChatStatus,
  unlinkTeamChat,
} from '../src/lib/notifications-api'

vi.mock('../src/lib/notifications-api', () => ({
  fetchTeamChatStatus: vi.fn(),
  createTeamChatLink: vi.fn(),
  unlinkTeamChat: vi.fn(),
}))
vi.mock('vue-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const chat = { title: 'Студия', linkedAt: '2026-12-04T09:00:00.000Z', linkedByName: 'Анна Ли' }

const button = (name: string) => page.getByRole('button', { name })

enableAutoUnmount(afterEach)

describe('TeamChatSettings', () => {
  beforeEach(() => {
    vi.mocked(fetchTeamChatStatus)
      .mockReset()
      .mockResolvedValue({ ok: true, chat: null, botAvailable: true })
    vi.mocked(createTeamChatLink).mockReset()
    vi.mocked(unlinkTeamChat).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(toast.error).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const mountCard = () => mount(TeamChatSettings, { attachTo: document.body })

  it('группы нет: «Подключить группу» открывает startgroup-ссылку в новом окне', async () => {
    const win = { opener: {} as unknown, location: { href: '' }, close: vi.fn() }
    const open = vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window)
    vi.mocked(createTeamChatLink).mockResolvedValue({
      ok: true,
      url: 'https://t.me/dazzle_bot?startgroup=tok',
    })
    mountCard()
    await button('Подключить группу').click()
    expect(open).toHaveBeenCalledWith('', '_blank')
    await vi.waitFor(() => expect(win.location.href).toBe('https://t.me/dazzle_bot?startgroup=tok'))
    expect(win.opener).toBeNull()
  })

  it('бот пропал между загрузкой и тапом: окно закрывается, подключить нельзя', async () => {
    const win = { opener: {}, location: { href: '' }, close: vi.fn() }
    vi.spyOn(window, 'open').mockReturnValue(win as unknown as Window)
    vi.mocked(createTeamChatLink).mockResolvedValue({ ok: false, error: 'bot_unavailable' })
    mountCard()
    await button('Подключить группу').click()
    await expect
      .element(page.getByText('Бот Telegram сейчас недоступен, попробуйте позже.'))
      .toBeVisible()
    expect(win.close).toHaveBeenCalledOnce()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('группа подключена: название, кто подключил, «Сменить группу» и «Отключить»', async () => {
    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat, botAvailable: true })
    mountCard()
    await expect.element(page.getByText('Студия')).toBeVisible()
    await expect.element(page.getByText(/Анна Ли/)).toBeVisible()
    await expect.element(button('Сменить группу')).toBeVisible()
    await expect.element(button('Подключить группу')).not.toBeInTheDocument()

    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat: null, botAvailable: true })
    await button('Отключить').click()
    // Сначала подтверждение: бот выйдет из группы, вернуть одним тапом нельзя.
    await expect.element(page.getByText('Отключить группу?')).toBeVisible()
    expect(unlinkTeamChat).not.toHaveBeenCalled()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Отключить' }).click()
    expect(unlinkTeamChat).toHaveBeenCalledOnce()
    await expect.element(button('Подключить группу')).toBeVisible()
    await expect.element(page.getByText('Отключить группу?')).not.toBeInTheDocument()
  })

  it('бот пропал при «Сменить группу»: группа остается, «Отключить» на месте', async () => {
    vi.spyOn(window, 'open').mockReturnValue({
      opener: {},
      location: { href: '' },
      close: vi.fn(),
    } as unknown as Window)
    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat, botAvailable: true })
    vi.mocked(createTeamChatLink).mockResolvedValue({ ok: false, error: 'bot_unavailable' })
    mountCard()
    await button('Сменить группу').click()
    await expect.element(button('Сменить группу')).not.toBeInTheDocument()
    await expect.element(page.getByText('Студия')).toBeVisible()
    await expect.element(button('Отключить')).toBeVisible()
  })

  it('группа подключена, а бот недоступен: отключить можно, сменить нельзя', async () => {
    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat, botAvailable: false })
    mountCard()
    await expect.element(button('Отключить')).toBeVisible()
    await expect.element(button('Сменить группу')).not.toBeInTheDocument()
  })

  it('группы нет и бот недоступен — «Бот недоступен» без кнопок', async () => {
    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat: null, botAvailable: false })
    mountCard()
    await expect
      .element(page.getByText('Бот Telegram сейчас недоступен, попробуйте позже.'))
      .toBeVisible()
    await expect.element(button('Подключить группу')).not.toBeInTheDocument()
  })

  it('сбой отключения — тост, группа остается', async () => {
    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat, botAvailable: true })
    vi.mocked(unlinkTeamChat).mockResolvedValue({ ok: false, error: 'internal' })
    mountCard()
    await button('Отключить').click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Отключить' }).click()
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce())
    await expect.element(page.getByText('Студия')).toBeVisible()
  })

  it('перечитывает статус после возврата на вкладку', async () => {
    mountCard()
    await expect.element(button('Подключить группу')).toBeVisible()
    vi.mocked(fetchTeamChatStatus).mockResolvedValue({ ok: true, chat, botAvailable: true })
    window.dispatchEvent(new Event('focus'))
    await expect.element(page.getByText('Студия')).toBeVisible()
  })
})
