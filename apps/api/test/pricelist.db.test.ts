import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/env.js', () => ({
  env: {
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgres://placeholder@localhost:5432/placeholder',
  },
}))

import { _setDbForTest, type Db } from '../src/db/client.js'
import { createService, updateService } from '../src/db/pricelist.js'

// Так Drizzle оборачивает ошибку postgres-js.
const violation = (constraint: string) =>
  new Error('Failed query', {
    cause: Object.assign(new Error('violates constraint'), { constraint_name: constraint }),
  })

function failWrites(err: Error) {
  const rejected = { returning: () => Promise.reject(err) }
  _setDbForTest({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: 1 }] }) }) }),
    insert: () => ({ values: () => rejected }),
    update: () => ({ set: () => ({ where: () => rejected }) }),
  } as unknown as Db)
}

const input = {
  sectionId: 1,
  name: 'Мойка',
  priceClass1Min: 1,
  priceClass2Min: 1,
  priceClass3Min: 1,
  priceClass4Min: 1,
}

afterEach(() => _setDbForTest(null))

describe('ограничения services', () => {
  it.each([
    ['services_section_id_name_uq', 'duplicate_name'],
    ['services_section_id_sections_id_fk', 'not_found'],
  ])('нарушение %s становится %s', async (constraint, code) => {
    failWrites(violation(constraint))
    await expect(createService(input)).rejects.toMatchObject({ code })
    await expect(updateService(7, input)).rejects.toMatchObject({ code })
  })
})
