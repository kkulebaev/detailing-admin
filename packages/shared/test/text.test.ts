import { describe, it, expect } from 'vitest'
import { carInputSchema, clientInputSchema } from '../src/client.js'
import { payoutInputSchema, workHoursInputSchema } from '../src/salaries.js'

describe('текст, который не примет база', () => {
  it('NUL отклоняется в заметках и данных клиента', () => {
    const payout = { masterId: 1, payoutDate: '2027-03-01', amount: 5 }
    const hours = { masterId: 1, workDate: '2027-03-01', hours: 1 }
    const client = { phone: '+79991234567', name: 'Иван' }
    for (const [schema, input, bad] of [
      [payoutInputSchema, payout, { note: 'a\0' }],
      [workHoursInputSchema, hours, { note: 'a\0' }],
      [clientInputSchema, client, { name: 'a\0' }],
      [clientInputSchema, client, { cars: [{ makeModel: 'a\0b' }] }],
    ] as const) {
      expect(schema.safeParse(input).success).toBe(true)
      expect(schema.safeParse({ ...input, ...bad }).success).toBe(false)
    }
  })

  it('номер, который не помещается после перевода в верхний регистр, отклоняется', () => {
    const fits = (plate: string) => carInputSchema.safeParse({ makeModel: 'BMW', plate }).success
    expect(fits('ß'.repeat(16))).toBe(true)
    expect(fits('ß'.repeat(17))).toBe(false)
  })
})
