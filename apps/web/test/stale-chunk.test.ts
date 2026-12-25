import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { reloadOnStaleChunk } from '@/lib/stale-chunk'

const Page = { render: () => null }
const ENTRY = '/assets/index-old.js'
const html = (entry: string) => new Response(`<script type="module" src="${entry}"></script>`)

// В тестах нет сборки с ее обработчиком предзагрузки, поэтому событие шлем как Vite.
function failChunk(): Promise<never> {
  const error = new TypeError('Failed to fetch dynamically imported module')
  window.dispatchEvent(Object.assign(new Event('vite:preloadError'), { payload: error }))
  return Promise.reject(error)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

// Проверка сборки читает тело ответа, и одного flushPromises на нее не всегда хватает.
const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

async function setup() {
  const open = vi.fn<(url: string) => void>()
  const slow = deferred<void>()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Page },
      { path: '/other', component: Page },
      { path: '/stale', component: failChunk },
      { path: '/slow-stale', component: () => slow.promise.then(failChunk) },
      { path: '/refused', component: Page },
      { path: '/broken', component: () => Promise.reject(new Error('bug')) },
    ],
  })
  // Раньше защиты, как отказ уйти со страницы: ее beforeEach такой переход не видит.
  router.beforeEach((to) => to.path !== '/refused')
  reloadOnStaleChunk(router, { open, entry: () => ENTRY })
  await router.push('/')
  const go = async (path: string) => {
    await router.push(path).catch(() => {})
    await settle()
  }
  return { go, open, failSlow: slow.resolve }
}

describe('reloadOnStaleChunk', () => {
  const fetchPage = vi.fn<typeof fetch>()

  beforeEach(() => {
    sessionStorage.clear()
    fetchPage.mockReset().mockImplementation(async () => html('/assets/index-new.js'))
    vi.stubGlobal('fetch', fetchPage)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    sessionStorage.clear()
  })

  it('открывает нужную страницу заново вместе с фильтрами', async () => {
    const { go, open } = await setup()
    await go('/stale?page=2')
    expect(open.mock.calls).toEqual([['/stale?page=2']])
    expect(fetchPage).toHaveBeenCalledWith('/stale?page=2', {
      cache: 'reload',
      signal: expect.any(AbortSignal),
    })
  })

  it('не перезагружает по кругу, но спустя паузу помогает снова', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
    const before = await setup()
    await before.go('/stale')
    expect(before.open).toHaveBeenCalledTimes(1)

    // Новый роутер с той же sessionStorage — это вкладка после перезагрузки.
    const after = await setup()
    await after.go('/stale')
    expect(after.open).not.toHaveBeenCalled()

    now.mockReturnValue(1_030_000)
    await after.go('/stale')
    expect(after.open).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['связи нет', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['сервер отвечает ошибкой', async () => new Response('', { status: 502 })],
    ['сборка та же', async () => html(ENTRY)],
  ])('оставляет приложение открытым, если %s', async (_name, respond) => {
    fetchPage.mockImplementation(respond)
    const { go, open } = await setup()
    await go('/stale')
    expect(fetchPage).toHaveBeenCalledTimes(1)
    expect(open).not.toHaveBeenCalled()
  })

  it('не реагирует на фоновую предзагрузку и посторонние ошибки', async () => {
    const { go, open } = await setup()
    await failChunk().catch(() => {})
    await go('/broken')
    expect(fetchPage).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
  })

  it.each([
    ['ушли на другую', '/other'],
    ['решили остаться на текущей', '/'],
    ['отказались уходить', '/refused'],
  ])('не уводит на страницу, если с нее %s', async (_name, next) => {
    const { go, open, failSlow } = await setup()
    const superseded = go('/slow-stale')
    await settle()
    await go(next)
    failSlow()
    await superseded
    expect(open).not.toHaveBeenCalled()
  })

  it.each(['/other', '/refused'])('не уводит, если во время проверки нажали %s', async (next) => {
    const answer = deferred<Response>()
    fetchPage.mockReturnValue(answer.promise)
    const { go, open } = await setup()
    await go('/stale')
    await go(next)
    answer.resolve(html('/assets/index-new.js'))
    await settle()
    expect(open).not.toHaveBeenCalled()
  })
})
