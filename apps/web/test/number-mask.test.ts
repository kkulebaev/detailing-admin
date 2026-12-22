import { describe, expect, it } from 'vitest'
import { maskThousands } from '@/lib/number-mask'

const digits = (raw: string, max?: number) =>
  maskThousands(raw, raw.length, max).value.replace(/\D/g, '')

describe('maskThousands: предел', () => {
  it('пропускает сам предел и отбрасывает цифру, с которой число его превысит', () => {
    expect(digits('100 000 000', 100_000_000)).toBe('100000000')
    expect(digits('100000001', 100_000_000)).toBe('10000000')
    expect(digits('1000000000', 100_000_000)).toBe('100000000')
  })

  it('без предела ничего не отбрасывает', () => {
    expect(digits('12345678901')).toBe('12345678901')
  })
})
