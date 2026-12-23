import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page } from 'vitest/browser'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import type { Role } from '@detailing-admin/shared'
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar'
import { useTabPrefetch } from '@/composables/use-tab-prefetch'
import { useAuthStore } from '@/stores/auth'
import { createTestRouter } from './helpers/router'

const NAMES = [
  'booking',
  'bookings',
  'schedule',
  'salaries',
  'employee',
  'profile',
  'clients',
  'pricelist',
  'masters',
  'analytics',
]
const Blank = defineComponent({ render: () => null })

async function mountHost(role: Role, failing?: string) {
  const loaded: string[] = []
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { login: 'u', role, firstName: '', lastName: '' }
  const router = await createTestRouter('/', {
    routes: [
      { path: '/', component: Blank },
      ...NAMES.map((name) => ({
        path: `/${name}`,
        name,
        component: async () => {
          loaded.push(name)
          if (name === failing) throw new Error('offline')
          return Blank
        },
      })),
    ],
  })
  let openMenu = () => {}
  const Host = defineComponent({
    setup() {
      useTabPrefetch()
      const { setOpenMobile } = useSidebar()
      openMenu = () => setOpenMobile(true)
      return () => null
    },
  })
  const wrapper = mount(
    defineComponent({ render: () => h(SidebarProvider, null, () => h(Host)) }),
    { global: { plugins: [pinia, router] } },
  )
  return { loaded, wrapper, openMenu: () => openMenu() }
}

enableAutoUnmount(afterEach)

describe('useTabPrefetch', () => {
  beforeEach(async () => {
    await page.viewport(390, 844)
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['admin', ['bookings', 'schedule', 'booking', 'salaries']],
    ['employee', ['bookings', 'schedule', 'employee', 'profile']],
  ] as const)('у %s после паузы грузит страницы нижней панели', async (role, expected) => {
    const { loaded } = await mountHost(role)
    expect(loaded).toEqual([])
    await vi.advanceTimersByTimeAsync(2000)
    expect(loaded).toEqual(expected)
  })

  it('открытое меню грузит свои страницы, кроме тяжелой аналитики', async () => {
    const { loaded, openMenu } = await mountHost('admin')
    openMenu()
    await vi.advanceTimersByTimeAsync(100)
    expect(loaded).toEqual(['clients', 'pricelist', 'masters'])
  })

  it('останавливается на первой ошибке', async () => {
    const { loaded } = await mountHost('admin', 'schedule')
    await vi.advanceTimersByTimeAsync(2000)
    expect(loaded).toEqual(['bookings', 'schedule'])
  })

  it('на широком экране и после размонтирования ничего не грузит', async () => {
    const closed = await mountHost('admin')
    closed.wrapper.unmount()
    await page.viewport(1280, 800)
    const wide = await mountHost('admin')
    await vi.advanceTimersByTimeAsync(2000)
    expect([...closed.loaded, ...wide.loaded]).toEqual([])
  })
})
