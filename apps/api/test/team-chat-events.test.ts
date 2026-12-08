import { describe, it, expect } from 'vitest'
import { teamChatMessage, type TeamChatBooking } from '../src/notifications/events.js'

const booking: TeamChatBooking = {
  id: 'bk1',
  name: 'Иван Петров',
  car: 'Kia Rio',
  service: 'Мойка: Комплекс',
  dateFrom: '2026-12-05',
  dateTo: null,
  timeFrom: '10:00',
  timeTo: null,
  masters: ['Анна', 'Олег'],
  responsible: 'Анна',
  readiness: '',
}

const card = [
  '📅 05.12',
  '⏰ 10:00',
  '🚗 Kia Rio',
  '📯 Мойка: Комплекс',
  '🥷 Анна, Олег',
  '👮 Анна',
  '',
  '🧑‍💻 Мария',
]

describe('teamChatMessage', () => {
  it.each([
    ['create', 'Новая запись'],
    ['restore', 'Запись восстановлена'],
    ['delete', 'Запись удалена'],
  ] as const)('%s → «%s»: карточка с автором, без имени клиента', (kind, title) => {
    expect(teamChatMessage({ kind, booking }, 'Мария')).toEqual({ title, lines: card })
  })

  it('диапазон дат, время до, разделы услуги строками; без автора и мастеров', () => {
    const msg = teamChatMessage(
      {
        kind: 'create',
        booking: {
          ...booking,
          dateTo: '2026-12-07',
          timeTo: '18:00',
          service: 'Мойка: Комплекс\nПолировка: Кузов, Фары ×2',
          masters: [],
          responsible: '',
        },
      },
      '',
    )
    expect(msg?.lines).toEqual([
      '📅 05.12–07.12',
      '⏰ 10:00–18:00',
      '🚗 Kia Rio',
      '📯 Мойка: Комплекс',
      'Полировка: Кузов, Фары ×2',
      '🥷 —',
      '👮 —',
    ])
  })

  it('перенос, услуги и смена мастеров — было → стало в своих строках', () => {
    const msg = teamChatMessage(
      {
        kind: 'update',
        before: booking,
        after: {
          ...booking,
          dateFrom: '2026-12-06',
          service: 'Мойка: Комплекс, Химчистка',
          masters: ['Анна'],
          responsible: 'Олег',
        },
      },
      'Мария',
    )
    expect(msg).toEqual({
      title: 'Запись изменена',
      lines: [
        '📅 05.12 → 06.12',
        '⏰ 10:00',
        '🚗 Kia Rio',
        '📯 Мойка: Комплекс, Химчистка',
        'Добавлено: Химчистка',
        '🥷 Анна, Олег → Анна',
        '👮 Анна → Олег',
        '',
        '🧑‍💻 Мария',
      ],
    })
  })

  it.each([
    ['Перенос', 'Запись перенесена'],
    ['Отмена', 'Запись отменена'],
  ] as const)('статус «%s» → «%s», карточка без статуса', (readiness, title) => {
    expect(
      teamChatMessage(
        { kind: 'update', before: booking, after: { ...booking, readiness } },
        'Мария',
      ),
    ).toEqual({ title, lines: card })
  })

  it('отмена вместе с правкой — заголовок по статусу, изменения в карточке', () => {
    const msg = teamChatMessage(
      {
        kind: 'update',
        before: booking,
        after: { ...booking, readiness: 'Отмена', car: 'Kia Ceed' },
      },
      '',
    )
    expect(msg?.title).toBe('Запись отменена')
    expect(msg?.lines).toContain('🚗 Kia Rio → Kia Ceed')
  })

  it.each([
    ['', 'Выдана'],
    ['Отмена', ''],
    ['Отмена', 'Отмена'],
  ] as const)('статус %j → %j без других правок — сообщения нет', (from, to) => {
    expect(
      teamChatMessage(
        {
          kind: 'update',
          before: { ...booking, readiness: from },
          after: { ...booking, readiness: to },
        },
        '',
      ),
    ).toBeNull()
  })

  it('правка без видимых группе полей (имя клиента) — сообщения нет', () => {
    expect(
      teamChatMessage({ kind: 'update', before: booking, after: { ...booking, name: 'Петр' } }, ''),
    ).toBeNull()
  })
})
