import { describe, expect, it } from 'vitest'
import { fieldErrorsByField, fieldErrorsByPath } from '@/lib/form-errors'

describe('fieldErrorsByPath', () => {
  it('ключует ошибку полным путем, а ошибку без пути — подчеркиванием', () => {
    expect(
      fieldErrorsByPath([
        { path: ['cars', 0, 'plate'], message: 'Неверный номер' },
        { path: [], message: 'Общая ошибка' },
      ]),
    ).toEqual({ 'cars.0.plate': 'Неверный номер', _: 'Общая ошибка' })
  })

  it('оставляет последнее сообщение для одного пути', () => {
    expect(
      fieldErrorsByPath([
        { path: ['name'], message: 'первое' },
        { path: ['name'], message: 'второе' },
      ]),
    ).toEqual({ name: 'второе' })
  })
})

describe('fieldErrorsByField', () => {
  it('сводит путь к полю верхнего уровня и оставляет первое сообщение', () => {
    expect(
      fieldErrorsByField([
        { path: ['hours', 'min'], message: 'первое' },
        { path: ['hours'], message: 'второе' },
        { path: [], message: 'общее' },
      ]),
    ).toEqual({ hours: 'первое', _: 'общее' })
  })
})
