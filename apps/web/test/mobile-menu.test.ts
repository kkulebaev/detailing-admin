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

  async function swipeSlowly(share: number) {
    const drawer = document.querySelector<HTMLElement>('[role=dialog]')!
    const distance = drawer.offsetHeight * share
    const touch = (type: string, y: number) =>
      drawer.dispatchEvent(
        new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          touches:
            type === 'touchend'
              ? []
              : [new Touch({ identifier: 1, target: drawer, clientX: 100, clientY: y })],
        }),
      )
    touch('touchstart', 100)
    touch('touchmove', 101)
    // Пауза длиннее, чем нужно reka, чтобы счесть жест быстрым смахом.
    await new Promise((resolve) => setTimeout(resolve, 400))
    touch('touchmove', 100 + distance)
    await expect.poll(() => drawer.hasAttribute('data-swiping')).toBe(true)
    touch('touchend', 100 + distance)
    return { drawer, distance }
  }
  const shift = (drawer: HTMLElement) =>
    Number.parseFloat(drawer.style.getPropertyValue('--drawer-swipe-movement-y'))

  it('медленный свайп на треть высоты закрывает меню без скачка вверх', async () => {
    await openMenu()
    const { drawer, distance } = await swipeSlowly(0.35)
    expect(shift(drawer)).toBeCloseTo(distance, 0)
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  })

  // Затемнение, которое гаснет дольше шторки, держит экран темным после ее ухода.
  it('затемнение уходит одновременно со шторкой', async () => {
    await openMenu()
    const drawer = document.querySelector<HTMLElement>('[data-slot=drawer-content]')!
    const overlay = document.querySelector<HTMLElement>('[data-slot=drawer-overlay]')!
    const durations: string[][] = []
    const observer = new MutationObserver(() => {
      if (drawer.dataset.state !== 'closed' || overlay.dataset.state !== 'closed') return
      durations.push([drawer, overlay].map((el) => getComputedStyle(el).animationDuration))
      observer.disconnect()
    })
    for (const el of [drawer, overlay]) observer.observe(el, { attributeFilter: ['data-state'] })
    await page.getByRole('link', { name: 'Клиенты' }).click()
    await expect.poll(() => durations).toEqual([['0.2s', '0.2s']])
  })

  it('случайный короткий сдвиг возвращает меню на место', async () => {
    await openMenu()
    const { drawer } = await swipeSlowly(0.1)
    expect(shift(drawer)).toBe(0)
    await expect.poll(() => drawer.hasAttribute('data-swiping')).toBe(false)
    expect(drawer.dataset.state).toBe('open')
  })

  it('«Выйти» завершает сессию и ведет на вход', async () => {
    const router = await openMenu()
    await page.getByRole('button', { name: 'Выйти' }).click()
    expect(useAuthStore().logout).toHaveBeenCalledOnce()
    await expect.poll(() => router.currentRoute.value.name).toBe('login')
  })
})
