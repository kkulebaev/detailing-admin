import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page } from 'vitest/browser'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'

vi.mock('@/lib/queries', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return {
    usePendingScheduleRequestsQuery: () => ({
      data: ref({ ok: true, requests: [{}, {}] }),
      refresh: vi.fn(),
    }),
    useUnreadNotificationsQuery: () => ({ data: ref(undefined), refresh: vi.fn() }),
  }
})

import MobileTabBar from '@/components/MobileTabBar.vue'
import { SidebarProvider } from '@/components/ui/sidebar'
import { useAuthStore } from '@/stores/auth'
import { blankRoute, createTestRouter } from './helpers/router'

const NAMES = [
  'booking',
  'bookings',
  'schedule',
  'salaries',
  'employee',
  'notifications',
  'clients',
  'profile',
]
const Shell = defineComponent({ render: () => h(SidebarProvider, null, () => h(MobileTabBar)) })

async function mountBar(role: 'admin' | 'booker' | 'employee', path = '/bookings') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { login: 'u', role, firstName: '', lastName: '' }
  const router = await createTestRouter(path, {
    routes: NAMES.map((name) => blankRoute(`/${name}`, name)),
  })
  mount(Shell, { attachTo: document.body, global: { plugins: [pinia, router] } })
}

const hrefs = () => [...document.querySelectorAll('nav a')].map((a) => a.getAttribute('href'))
const active = () =>
  [...document.querySelectorAll('nav [data-active=true]')].map((el) => el.textContent?.trim())

enableAutoUnmount(afterEach)

describe('MobileTabBar', () => {
  beforeEach(() => page.viewport(390, 844))

  it.each([
    ['admin', '/salaries'],
    ['booker', '/employee', '/profile'],
  ] as const)('у %s в центре создание записи, за ней %s', async (role, ...rest) => {
    await mountBar(role)
    expect(hrefs()).toEqual(['/bookings', '/schedule', '/booking', ...rest])
    await expect.element(page.getByRole('link', { name: 'Новая запись' })).toBeVisible()
  })

  it('у сотрудника вместо создания записи свои часы', async () => {
    await mountBar('employee')
    expect(hrefs()).toEqual(['/bookings', '/schedule', '/employee', '/profile'])
  })

  it.each([
    ['/bookings', 'Записи'],
    ['/clients', 'Еще'],
  ])('на %s подсвечено «%s»', async (path, label) => {
    await mountBar('admin', path)
    expect(active()).toEqual([label])
  })

  it.each(['booker', 'employee'] as const)('у %s вместо «Еще» профиль', async (role) => {
    await mountBar(role, '/profile')
    expect(active()).toEqual(['Профиль'])
    await expect.element(page.getByRole('button', { name: 'Еще' })).not.toBeInTheDocument()
  })

  it('на уведомлениях админа «Еще» не подсвечено: они открываются из шапки', async () => {
    await mountBar('admin', '/notifications')
    expect(active()).toEqual([])
  })

  it('показывает админу счетчик заявок', async () => {
    await mountBar('admin')
    await expect
      .element(page.getByRole('link', { name: /^График\s*,\s*заявок на согласование: 2$/ }))
      .toBeVisible()
  })

  it('на широком экране скрыта', async () => {
    await page.viewport(1280, 800)
    await mountBar('admin')
    await expect.element(page.getByText('Еще')).not.toBeVisible()
  })
})
