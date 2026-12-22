import { describe, expect, it } from 'vitest'
import { formatAppVersion } from '@/lib/app-version'

const COMMIT = '62fe2a7c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a'

describe('formatAppVersion', () => {
  it('показывает короткий хеш и дату сборки', () => {
    expect(formatAppVersion(COMMIT, '2026-12-22T12:00:00Z')).toBe('62fe2a7 · 22.12.2026')
  })

  it('без корректной даты оставляет только хеш', () => {
    expect(formatAppVersion(COMMIT)).toBe('62fe2a7')
    expect(formatAppVersion(COMMIT, 'не дата')).toBe('62fe2a7')
  })

  it('без коммита версии нет', () => {
    expect(formatAppVersion(undefined, '2026-12-22T12:00:00Z')).toBeNull()
    expect(formatAppVersion('', '2026-12-22T12:00:00Z')).toBeNull()
  })
})
