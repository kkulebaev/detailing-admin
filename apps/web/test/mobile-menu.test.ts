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

  type Step = { share: number; wait: number }
  const slot = (name: string) => document.querySelector<HTMLElement>(`[data-slot=${name}]`)!

  async function drag(steps: Step[]) {
    const drawer = slot('drawer-content')
    const height = drawer.offsetHeight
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
    for (const { share, wait } of steps) {
      await new Promise((resolve) => setTimeout(resolve, wait))
      touch('touchmove', 100 + height * share)
    }
    return { drawer, height, release: () => touch('touchend', 0) }
  }
  const shift = (drawer: HTMLElement) =>
    Number.parseFloat(drawer.style.getPropertyValue('--drawer-swipe-movement-y'))

  it('после отпускания шторка только опускается', async () => {
    await openMenu()
    const { drawer, release } = await drag([{ share: 0.35, wait: 600 }])
    const tops = [drawer.getBoundingClientRect().top]
    release()
    while (drawer.isConnected) {
      tops.push(drawer.getBoundingClientRect().top)
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }
    expect(tops.length).toBeGreaterThan(5)
    expect(tops).toEqual(tops.toSorted((a, b) => a - b))
  })

  // На iPhone анимация ухода заканчивалась раньше, чем шторка исчезала из DOM.
  it('закрытая шторка стоит за краем экрана и без анимации', async () => {
    await openMenu()
    const { drawer, release } = await drag([{ share: 0.35, wait: 600 }])
    release()
    await expect.poll(() => drawer.dataset.state).toBe('closed')
    for (const animation of drawer.getAnimations()) animation.cancel()
    expect(drawer.getBoundingClientRect().top).toBeGreaterThanOrEqual(window.innerHeight)
  })

  it('открытое меню не выделяет первый пункт фокусом', async () => {
    await openMenu()
    await expect.poll(() => document.activeElement).toBe(slot('drawer-content'))
  })

  it('короткий быстрый смах закрывает меню', async () => {
    await openMenu()
    const { release } = await drag([{ share: 0.2, wait: 30 }])
    release()
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument()
  })

  it.each([
    { name: 'случайный короткий сдвиг', steps: [{ share: 0.1, wait: 600 }] },
    {
      name: 'разворот вверх',
      steps: [
        { share: 0.7, wait: 300 },
        { share: 0.55, wait: 50 },
      ],
    },
  ])('$name возвращает меню на место', async ({ steps }) => {
    await openMenu()
    const { drawer, release } = await drag(steps)
    release()
    expect(shift(drawer)).toBe(0)
    expect(slot('drawer-overlay').style.opacity).toBe('')
    await expect.poll(() => drawer.hasAttribute('data-swiping')).toBe(false)
    expect(drawer.dataset.state).toBe('open')
  })

  it('затемнение светлеет вслед за пальцем', async () => {
    await openMenu()
    const { release } = await drag([{ share: 0.5, wait: 50 }])
    expect(Number(slot('drawer-overlay').style.opacity)).toBeCloseTo(0.5, 1)
    release()
  })

  // Затемнение, которое гаснет дольше шторки, держит экран темным после ее ухода.
  it('затемнение уходит одновременно со шторкой', async () => {
    await openMenu()
    const layers = [slot('drawer-content'), slot('drawer-overlay')]
    const durations: string[][] = []
    const observer = new MutationObserver(() => {
      if (layers.some((el) => el.dataset.state !== 'closed')) return
      durations.push(layers.map((el) => getComputedStyle(el).animationDuration))
      observer.disconnect()
    })
    for (const el of layers) observer.observe(el, { attributeFilter: ['data-state'] })
    await page.getByRole('link', { name: 'Клиенты' }).click()
    await expect.poll(() => durations).toEqual([['0.35s', '0.35s']])
  })

  it('«Выйти» завершает сессию и ведет на вход', async () => {
    const router = await openMenu()
    await page.getByRole('button', { name: 'Выйти' }).click()
    expect(useAuthStore().logout).toHaveBeenCalledOnce()
    await expect.poll(() => router.currentRoute.value.name).toBe('login')
  })
})
