import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type PulseModule = typeof import('../src/lib/pulse.js')
let pulse: PulseModule

const pulseScript = () =>
  document.head.querySelector<HTMLScriptElement>('script[src="https://js.ciphera.net/script.js"]')

// Очередь и последний логин живут в модуле, поэтому каждый тест берет свежий экземпляр.
beforeEach(async () => {
  vi.resetModules()
  pulse = await import('../src/lib/pulse.js')
})

afterEach(() => {
  pulseScript()?.remove()
  delete window.pulse
  vi.unstubAllEnvs()
})

function loadTracker() {
  vi.stubEnv('VITE_PULSE_SITES', `${location.hostname}=def456`)
  pulse.initPulse()
  const track = vi.fn()
  return {
    track,
    finishLoading: () => {
      window.pulse = { track }
      pulseScript()?.dispatchEvent(new Event('load'))
    },
  }
}

describe('trackEvent', () => {
  it('passes the event to the loaded tracker', () => {
    const track = vi.fn()
    window.pulse = { track }
    pulse.trackEvent('booking_form_error', { reason: 'network' })
    expect(track).toHaveBeenCalledWith('booking_form_error', { reason: 'network' })
  })

  it('is a no-op when the tracker is not installed', () => {
    expect(() => pulse.trackEvent('booking_created')).not.toThrow()
  })

  it('sends events queued before the tracker loads', () => {
    const tracker = loadTracker()
    pulse.trackEvent('booking_created')
    expect(tracker.track).not.toHaveBeenCalled()
    tracker.finishLoading()
    expect(tracker.track).toHaveBeenCalledWith('booking_created', undefined)
  })
})

describe('setPulseUser', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-05T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends the login once per day', () => {
    const track = vi.fn()
    window.pulse = { track }
    pulse.setPulseUser({ login: 'anna', role: 'booker' })
    pulse.setPulseUser(null)
    pulse.setPulseUser({ login: 'anna', role: 'booker' })
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('staff_session', { login: 'anna', role: 'booker' })

    // 21:30 UTC — уже следующие сутки по Москве.
    vi.setSystemTime(new Date('2026-12-05T21:30:00Z'))
    pulse.setPulseUser({ login: 'anna', role: 'booker' })
    expect(track).toHaveBeenCalledTimes(2)
  })

  it('sends again when another login signs in the same day', () => {
    const track = vi.fn()
    window.pulse = { track }
    pulse.setPulseUser({ login: 'anna', role: 'booker' })
    pulse.setPulseUser({ login: 'boris', role: 'employee' })
    expect(track).toHaveBeenCalledTimes(2)
  })

  it('does not mark the day when the tracker is not installed', () => {
    pulse.setPulseUser({ login: 'anna', role: 'booker' })
    expect(localStorage.length).toBe(0)
  })
})

describe('initPulse', () => {
  it('does nothing without VITE_PULSE_SITES', () => {
    vi.stubEnv('VITE_PULSE_SITES', '')
    pulse.initPulse()
    expect(pulseScript()).toBeNull()
  })

  it('does nothing on a host without its own site', () => {
    vi.stubEnv('VITE_PULSE_SITES', 'example.com=abc123')
    pulse.initPulse()
    expect(pulseScript()).toBeNull()
  })

  it('injects the tracker with the key of the current host', () => {
    vi.stubEnv('VITE_PULSE_SITES', `example.com=abc123, ${location.hostname}=def456`)
    pulse.initPulse()
    const script = pulseScript()
    expect(script?.defer).toBe(true)
    expect(script?.dataset.domain).toBe(location.hostname)
    expect(script?.dataset.siteKey).toBe('def456')
  })
})
