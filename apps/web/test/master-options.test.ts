import { describe, expect, it } from 'vitest'
import type { Master } from '@detailing-admin/shared'
import { resolveMasterOptions } from '@/lib/master-options'

function master(overrides: Partial<Master>): Master {
  return {
    id: 1,
    name: 'Тест',
    position: 0,
    paidSalary: true,
    userId: '00000000-0000-4000-8000-000000000005',
    ...overrides,
  }
}

describe('resolveMasterOptions', () => {
  it('возвращает пустой список, если data не определена', () => {
    expect(resolveMasterOptions(undefined)).toEqual([])
  })

  it('возвращает пустой список, если исходный список пуст', () => {
    expect(resolveMasterOptions([])).toEqual([])
  })

  it('возвращает имена всех мастеров по порядку', () => {
    const rows = [
      master({ id: 1, name: 'Первый' }),
      master({ id: 2, name: 'Второй' }),
      master({ id: 3, name: 'Третий' }),
    ]
    expect(resolveMasterOptions(rows)).toEqual(['Первый', 'Второй', 'Третий'])
  })
})
