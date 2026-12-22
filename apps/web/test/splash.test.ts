import { afterEach, describe, expect, it, vi } from 'vitest'
import { leaveSplash } from '@/lib/splash'

const splash = () => document.getElementById('app-splash')

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('leaveSplash', () => {
  it('увозит машину и фон за правый край и убирает заставку', async () => {
    document.body.innerHTML = `
      <div id="app-splash" style="position: fixed; inset: 0; overflow: hidden">
        <div class="backdrop" style="position: absolute; inset: 0"></div>
        <div class="car" style="position: absolute; left: 100px; width: 200px; height: 50px"></div>
      </div>`
    const moving = [...splash()!.querySelectorAll('.car, .backdrop')]
    const left = leaveSplash()
    expect(getComputedStyle(splash()!).pointerEvents).toBe('none')

    const animations = moving.flatMap((el) => el.getAnimations())
    for (const animation of animations) {
      animation.pause()
      animation.currentTime = animation.effect!.getComputedTiming().endTime!
    }
    for (const el of moving) {
      expect(el.getBoundingClientRect().left).toBeGreaterThanOrEqual(window.innerWidth)
    }

    for (const animation of animations) animation.finish()
    await left
    expect(splash()).toBeNull()
  })

  it('убирает заставку, даже если анимация не запустилась', async () => {
    document.body.innerHTML = '<div id="app-splash"><div class="car"></div></div>'
    vi.spyOn(Element.prototype, 'animate').mockImplementation(() => {
      throw new Error('animate failed')
    })
    await expect(leaveSplash()).rejects.toThrow('animate failed')
    expect(splash()).toBeNull()
  })

  it('при отключенных анимациях растворяется, машина не едет', async () => {
    document.body.innerHTML = '<div id="app-splash"><div class="car"></div></div>'
    const real = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      real(query.includes('prefers-reduced-motion') ? 'all' : query),
    )
    const car = splash()!.querySelector('.car')!
    const left = leaveSplash()
    expect(splash()!.getAnimations()).toHaveLength(1)
    expect(car.getAnimations()).toHaveLength(0)
    await left
    expect(splash()).toBeNull()
  })

  it('ничего не делает, если заставки нет', async () => {
    await expect(leaveSplash()).resolves.toBeUndefined()
  })
})
