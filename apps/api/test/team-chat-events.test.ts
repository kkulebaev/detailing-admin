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
  readiness: '',
}

describe('teamChatMessage', () => {
  it.each([
    ['create', 'Новая запись'],
    ['restore', 'Запись восстановлена'],
    ['delete', 'Запись удалена'],
  ] as const)('%s → «%s» с мастерами и автором, без имени клиента', (kind, title) => {
    expect(teamChatMessage({ kind, booking }, 'Мария')).toEqual({
      title,
      lines: ['05.12, 10:00 · Kia Rio · Мойка: Комплекс', 'Мастера: Анна, Олег', '— Мария'],
    })
  })

  it('статус новой записи показывается, пустой мастер — прочерк', () => {
    const msg = teamChatMessage(
      { kind: 'create', booking: { ...booking, masters: [], readiness: 'Подтвердил' } },
      '',
    )
    expect(msg?.lines).toEqual([
      '05.12, 10:00 · Kia Rio · Мойка: Комплекс',
      'Мастера: —',
      'Статус: Подтвердил',
    ])
  })

  it('только готовность: заголовок — новый статус', () => {
    const msg = teamChatMessage(
      { kind: 'update', before: booking, after: { ...booking, readiness: 'Выдана' } },
      'Мария',
    )
    expect(msg).toEqual({
      title: 'Статус: Выдана',
      lines: [
        '05.12, 10:00 · Kia Rio · Мойка: Комплекс',
        'Статус: без статуса → Выдана',
        '— Мария',
      ],
    })
  })

  it('снятый статус', () => {
    const msg = teamChatMessage(
      {
        kind: 'update',
        before: { ...booking, readiness: 'В работе' },
        after: booking,
      },
      '',
    )
    expect(msg?.title).toBe('Статус записи снят')
  })

  it('перенос и смена мастеров — «Запись изменена» с было → стало', () => {
    const msg = teamChatMessage(
      {
        kind: 'update',
        before: booking,
        after: { ...booking, dateFrom: '2026-12-06', masters: ['Анна'] },
      },
      'Мария',
    )
    expect(msg).toEqual({
      title: 'Запись изменена',
      lines: [
        '06.12, 10:00 · Kia Rio · Мойка: Комплекс',
        'Дата: 05.12, 10:00 → 06.12, 10:00',
        'Мастера: Анна, Олег → Анна',
        '— Мария',
      ],
    })
  })

  it('правка без видимых группе полей (имя клиента) — сообщения нет', () => {
    expect(
      teamChatMessage({ kind: 'update', before: booking, after: { ...booking, name: 'Петр' } }, ''),
    ).toBeNull()
  })
})
