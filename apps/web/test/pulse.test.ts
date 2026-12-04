import { afterEach, describe, expect, it, vi } from 'vitest'
import { initPulse, trackEvent } from '../src/lib/pulse.js'

const pulseScript = () =>
  document.head.querySelector<HTMLScriptElement>('script[src="https://js.ciphera.net/script.js"]')

afterEach(() => {
  pulseScript()?.remove()
  vi.unstubAllEnvs()
})

describe('trackEvent', () => {
  afterEach(() => {
    delete window.pulse
  })

  it('passes the event to the loaded tracker', () => {
    const track = vi.fn()
    window.pulse = { track }
    trackEvent('booking_form_error', { reason: 'network' })
    expect(track).toHaveBeenCalledWith('booking_form_error', { reason: 'network' })
  })

  it('is a no-op before the tracker loads', () => {
    expect(() => trackEvent('booking_created')).not.toThrow()
  })
})

describe('initPulse', () => {
  it('does nothing without VITE_PULSE_SITES', () => {
    vi.stubEnv('VITE_PULSE_SITES', '')
    initPulse()
    expect(pulseScript()).toBeNull()
  })

  it('does nothing on a host without its own site', () => {
    vi.stubEnv('VITE_PULSE_SITES', 'example.com=abc123')
    initPulse()
    expect(pulseScript()).toBeNull()
  })

  it('injects the tracker with the key of the current host', () => {
    vi.stubEnv('VITE_PULSE_SITES', `example.com=abc123, ${location.hostname}=def456`)
    initPulse()
    const script = pulseScript()
    expect(script?.defer).toBe(true)
    expect(script?.dataset.domain).toBe(location.hostname)
    expect(script?.dataset.siteKey).toBe('def456')
  })
})
