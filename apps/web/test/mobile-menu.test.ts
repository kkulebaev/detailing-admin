import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page } from 'vitest/browser'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import MobileMenu from '@/components/MobileMenu.vue'
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar'
import { useAuthStore } from '@/stores/auth'
import { blankRoute, createTestRouter } from './helpers/router'

const NAMES = ['bookings', 'clients', 'pricelist', 'masters', 'analytics', 'employee', 'profile']
const onLogout = vi.fn()

const Opener = defineComponent({
  setup() {
    const { setOpenMobile } = useSidebar()
    return () => h('button', { onClick: () => setOpenMobile(true) }, 'Открыть')
  },
})
const Shell = defineComponent({
  render: () => h(SidebarProvider, null, () => [h(Opener), h(MobileMenu, { onLogout })]),
})

async function openMenu(role: 'admin' | 'booker' | 'employee', path = '/bookings') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { login: 'u', role, firstName: '', lastName: '' }
  const router = await createTestRouter(path, {
    routes: NAMES.map((name) => blankRoute(`/${name}`, name)),
  })
  mount(Shell, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await page.getByRole('button', { name: 'Открыть' }).click()
  await expect.element(page.getByRole('dialog', { name: 'Меню' })).toBeVisible()
  return router
}

const hrefs = () =>
  [...document.querySelectorAll('[role=dialog] a')].map((a) => a.getAttribute('href'))

enableAutoUnmount(afterEach)

describe('MobileMenu', () => {
  beforeEach(async () => {
    onLogout.mockClear()
    await page.viewport(390, 844)
  })

  it.each([
    ['admin', ['/clients', '/pricelist', '/masters', '/analytics', '/profile']],
    ['booker', ['/employee', '/profile']],
    ['employee', ['/profile']],
  ] as const)('у %s только то, чего нет в нижней панели', async (role, expected) => {
    await openMenu(role)
    expect(hrefs()).toEqual(expected)
  })

  it('переход открывает раздел и закрывает меню', async () => {
    const router = await openMenu('admin')
    await page.getByRole('link', { name: 'Клиенты' }).click()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
    expect(router.currentRoute.value.name).toBe('clients')
  })

  it('нажатие на текущий раздел тоже закрывает меню', async () => {
    await openMenu('admin', '/clients')
    await page.getByRole('link', { name: 'Клиенты' }).click()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  })

  it('«Выйти» сообщает о выходе', async () => {
    await openMenu('employee')
    await page.getByRole('button', { name: 'Выйти' }).click()
    expect(onLogout).toHaveBeenCalledOnce()
  })
})
