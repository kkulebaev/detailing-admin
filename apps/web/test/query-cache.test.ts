import { describe, expect, it } from 'vitest'
import { PiniaColada, useQueryCache } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { clearCacheOnLogin } from '@/lib/query-cache'
import { useAuthStore } from '@/stores/auth'

const user = (login: string) => ({ login, role: 'admin' as const, firstName: '', lastName: '' })

function setup() {
  const app = createApp({ render: () => null })
  app.use(createPinia())
  app.use(PiniaColada)
  return app.runWithContext(() => {
    const cache = useQueryCache()
    clearCacheOnLogin(cache)
    return { cache, auth: useAuthStore() }
  })
}

describe('clearCacheOnLogin', () => {
  it('следующий вошедший не видит данных прошлого аккаунта', () => {
    const { cache, auth } = setup()
    auth.user = user('first')
    cache.setQueryData(['bookings'], 'чужое')
    auth.clearSession()
    auth.user = user('second')
    expect(cache.getQueryData(['bookings'])).toBeUndefined()
  })

  it('ответ, запрошенный до выхода, не попадает в новую сессию', async () => {
    const { cache, auth } = setup()
    auth.user = user('first')
    let respond: (value: string) => void = () => {}
    const entry = cache.ensure({
      key: ['bookings'],
      query: () => new Promise<string>((resolve) => (respond = resolve)),
    })
    const request = cache.refresh(entry).catch(() => {})
    auth.clearSession()
    auth.user = user('second')
    respond('чужое')
    await request
    expect(cache.getQueryData(['bookings'])).toBeUndefined()
  })

  it('правка профиля кеш не трогает', () => {
    const { cache, auth } = setup()
    auth.user = user('first')
    cache.setQueryData(['bookings'], 'свое')
    auth.user = { ...user('first'), firstName: 'Имя' }
    expect(cache.getQueryData(['bookings'])).toBe('свое')
  })
})
