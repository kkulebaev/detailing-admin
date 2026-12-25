import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import posthogSdk from 'posthog-js/dist/module.slim.no-external'
import type { UserPublic } from '@detailing-admin/shared'
import { stripEventUrls } from '../src/lib/posthog.js'

const sdk = {
  init: vi.spyOn(posthogSdk, 'init'),
  capture: vi.spyOn(posthogSdk, 'capture'),
  identify: vi.spyOn(posthogSdk, 'identify'),
  reset: vi.spyOn(posthogSdk, 'reset'),
}

const anna: UserPublic = { login: 'anna', role: 'booker', firstName: 'Анна', lastName: 'Иванова' }

type PosthogModule = typeof import('../src/lib/posthog.js')

// Ключ и очередь живут в модуле, а vi.resetModules в Browser Mode его не сбрасывает:
// свежий экземпляр дает только новый адрес.
let instance = 0
function loadModule(token: string): Promise<PosthogModule> {
  vi.stubEnv('VITE_POSTHOG_KEY', token)
  instance += 1
  return import(/* @vite-ignore */ `/src/lib/posthog.ts?instance=${instance}`)
}

beforeEach(() => {
  sdk.init.mockReset().mockReturnValue(posthogSdk)
  sdk.capture.mockReset().mockReturnValue(undefined)
  sdk.identify.mockReset().mockReturnValue(undefined)
  sdk.reset.mockReset().mockReturnValue(undefined)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('posthog', () => {
  it('без ключа ничего не инициализирует и не шлет', async () => {
    const posthog = await loadModule('')
    posthog.trackEvent('booking_created')
    await posthog.initPosthog()
    posthog.trackEvent('booking_created')
    expect(sdk.init).not.toHaveBeenCalled()
    expect(sdk.capture).not.toHaveBeenCalled()
  })

  it('отправляет накопленное до загрузки SDK в исходном порядке', async () => {
    const posthog = await loadModule('phc_test')
    posthog.setPosthogUser(anna)
    posthog.trackPageview('/bookings')
    expect(sdk.identify).not.toHaveBeenCalled()

    await posthog.initPosthog()
    expect(sdk.identify).toHaveBeenCalledExactlyOnceWith('anna', {
      name: 'Анна Иванова',
      role: 'booker',
      installed_app: false,
      push_enabled: false,
      app_version: 'dev',
    })
    expect(sdk.capture).toHaveBeenCalledExactlyOnceWith(
      '$pageview',
      expect.objectContaining({
        $current_url: `${location.origin}/bookings`,
        $pathname: '/bookings',
      }),
    )
    expect(sdk.identify).toHaveBeenCalledBefore(sdk.capture)
  })

  it('после загрузки шлет сразу, а при выходе забывает аккаунт', async () => {
    const posthog = await loadModule('phc_test')
    await posthog.initPosthog()
    posthog.trackEvent('booking_form_error', { reason: 'network' })
    expect(sdk.capture).toHaveBeenCalledWith('booking_form_error', { reason: 'network' })
    posthog.setPosthogUser(null)
    expect(sdk.reset).toHaveBeenCalledOnce()
  })

  it('не роняет приложение, если SDK не запустился', async () => {
    sdk.init.mockImplementation(() => {
      throw new Error('blocked')
    })
    const posthog = await loadModule('phc_test')
    await expect(posthog.initPosthog()).resolves.toBeUndefined()
    expect(sdk.init).toHaveBeenCalledOnce()
    expect(() => posthog.trackEvent('booking_created')).not.toThrow()
    expect(sdk.capture).not.toHaveBeenCalled()
  })

  it('вырезает query из адресов на любой глубине', () => {
    const url = 'https://example.com/bookings?q=%2B79160000001'
    const clean = 'https://example.com/bookings'
    const event = {
      uuid: '1',
      event: '$pageleave',
      properties: { $current_url: url, reason: 'что? где', nested: { list: [url] } },
      $set: { last: url },
      $set_once: { $initial_current_url: url },
    }
    expect(stripEventUrls(event)).toEqual({
      ...event,
      properties: { $current_url: clean, reason: 'что? где', nested: { list: [clean] } },
      $set: { last: clean },
      $set_once: { $initial_current_url: clean },
    })
    expect(stripEventUrls(null)).toBeNull()
  })

  it('вырезает query из адресов в ключах тепловой карты и не теряет точки', () => {
    const page = 'https://example.com/bookings'
    const [first, second, third] = [{ x: 1 }, { x: 2 }, { x: 3 }]
    const event = {
      uuid: '1',
      event: '$$heatmap',
      properties: {
        $heatmap_data: {
          [`${page}?q=%2B7916`]: [first],
          [`${page}?q=%2B79160000001`]: [second],
          'https://example.com/clients': [third],
        },
      },
    }
    expect(stripEventUrls(event)?.properties).toEqual({
      $heatmap_data: { [page]: [first, second], 'https://example.com/clients': [third] },
    })
  })
})
