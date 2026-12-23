import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page } from 'vitest/browser'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import MobileMenu from '@/components/MobileMenu.vue'
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar'
import { useAuthStore } from '@/stores/auth'
import { blankRoute, createTestRouter } from './helpers/router'

const NAMES = ['bookings', 'clients', 'pricelist', 'masters', 'analytics', 'profile', 'login']

const Opener = defineComponent({
  setup() {
    const { setOpenMobile } = useSidebar()
    return () => h('button', { onClick: () => setOpenMobile(true) }, 'Открыть')
  },
})
const Shell = defineComponent({
  render: () => h(SidebarProvider, null, () => [h(Opener), h(MobileMenu)]),
})

async function openMenu(path = '/bookings') {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().user = { login: 'u', role: 'admin', firstName: '', lastName: '' }
  const router = await createTestRouter(path, {
    routes: NAMES.map((name) => blankRoute(`/${name}`, name)),
  })
  vi.spyOn(useAuthStore(), 'logout').mockResolvedValue()
  mount(Shell, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await page.getByRole('button', { name: 'Открыть' }).click()
  await expect.element(page.getByRole('dialog', { name: 'Меню' })).toBeVisible()
  return router
}

const hrefs = () =>
  [...document.querySelectorAll('[role=dialog] a')].map((a) => a.getAttribute('href'))

enableAutoUnmount(afterEach)

describe('MobileMenu', () => {
  beforeEach(() => page.viewport(390, 844))

  it('показывает только то, чего нет в нижней панели', async () => {
    await openMenu()
    expect(hrefs()).toEqual(['/clients', '/pricelist', '/masters', '/analytics', '/profile'])
  })

  it('переход открывает раздел и закрывает меню', async () => {
    const router = await openMenu()
    await page.getByRole('link', { name: 'Клиенты' }).click()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
    expect(router.currentRoute.value.name).toBe('clients')
  })

  it('нажатие на текущий раздел тоже закрывает меню', async () => {
    await openMenu('/clients')
    await page.getByRole('link', { name: 'Клиенты' }).click()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  })

  it('«Выйти» завершает сессию и ведет на вход', async () => {
    const router = await openMenu()
    await page.getByRole('button', { name: 'Выйти' }).click()
    expect(useAuthStore().logout).toHaveBeenCalledOnce()
    await expect.poll(() => router.currentRoute.value.name).toBe('login')
  })
})
