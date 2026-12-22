import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useRoutePending } from '@/composables/use-route-pending'

const Page = { render: () => h('div') }

async function setup() {
  let release!: () => void
  let fail!: (e: Error) => void
  const chunk = new Promise<typeof Page>((resolve, reject) => {
    release = () => resolve(Page)
    fail = reject
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Page },
      { path: '/slow', component: () => chunk },
      { path: '/never', component: () => new Promise<typeof Page>(() => {}) },
    ],
  })
  await router.push('/')
  let state!: ReturnType<typeof useRoutePending>
  const Probe = defineComponent({
    setup() {
      state = useRoutePending()
      return () => h('div')
    },
  })
  mount(Probe, { global: { plugins: [router] } })
  return { router, state, release, fail }
}

enableAutoUnmount(afterEach)

describe('useRoutePending', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('молчит первые 300 мс, а готовую страницу сразу перестает затемнять', async () => {
    const { router, state, release } = await setup()
    void router.push('/slow')
    await flushPromises()
    vi.advanceTimersByTime(299)
    expect(state.progress.value).toBe(false)
    vi.advanceTimersByTime(1)
    expect(state.dimmed.value).toBe(true)

    release()
    await flushPromises()
    expect(state.dimmed.value).toBe(false)
    expect(state.progress.value).toBe(true)
    vi.advanceTimersByTime(500)
    expect(state.progress.value).toBe(false)
  })

  it('не гаснет, когда переход вытеснен другим', async () => {
    const { router, state } = await setup()
    void router.push('/slow')
    await flushPromises()
    vi.advanceTimersByTime(300)
    void router.push('/never')
    await flushPromises()
    expect(state.dimmed.value).toBe(true)
  })

  it('снимает затемнение, если страница не загрузилась', async () => {
    const { router, state, fail } = await setup()
    const nav = router.push('/slow').catch(() => {})
    await flushPromises()
    vi.advanceTimersByTime(300)
    fail(new Error('chunk'))
    await nav
    await flushPromises()
    expect(state.dimmed.value).toBe(false)
  })
})
