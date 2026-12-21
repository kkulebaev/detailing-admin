import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page } from 'vitest/browser'
import type { BookingRow } from '@detailing-admin/shared'

vi.mock('@/lib/queries', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  return { useMastersQuery: () => ({ data: ref(undefined) }) }
})

vi.mock('@/composables/use-days-off-warning', async () => {
  const { computed } = await vi.importActual<typeof import('vue')>('vue')
  return { useDaysOffWarning: () => computed(() => []) }
})

const { updateBooking } = vi.hoisted(() => ({ updateBooking: vi.fn() }))
vi.mock('@/lib/bookings-api', () => ({ updateBooking }))

import BookingEditDialog from '@/components/BookingEditDialog.vue'

const BOOKING = {
  id: '4f6d8b2a-1c3e-4a5b-9d7f-0e1a2b3c4d5e',
  dateFrom: '2026-06-04',
  dateTo: null,
  timeFrom: '10:00',
  timeTo: null,
  name: 'Иван',
  phone: '+79991234567',
  car: 'Toyota Camry',
  service: 'Мойка',
  note: 'Пленка',
  amount: 5000,
  discount: 0,
  readiness: '',
  master: ['Андрей'],
  responsible: 'Лиза',
  carClass: 1,
} as unknown as BookingRow

enableAutoUnmount(afterEach)

// Поля заполняются при открытии, поэтому монтируем закрытым и открываем пропом.
async function mountOpen() {
  const wrapper = mount(BookingEditDialog, {
    attachTo: document.body,
    props: { open: false, booking: BOOKING },
  })
  await wrapper.setProps({ open: true })
  await expect.element(page.getByLabelText('Имя')).toHaveValue('Иван')
  return wrapper
}

beforeEach(() => {
  updateBooking.mockReset()
  updateBooking.mockResolvedValue({ ok: true })
})

async function save() {
  await page.getByRole('button', { name: 'Сохранить' }).click()
  await vi.waitFor(() => expect(updateBooking).toHaveBeenCalledOnce())
  return updateBooking.mock.calls[0]?.[1]
}

describe('BookingEditDialog: скидка', () => {
  it('скидка в рублях вычитается из суммы и уходит в запрос и примечание', async () => {
    await mountOpen()
    await page.getByLabelText('Скидка').fill('500')
    await expect.element(page.getByLabelText('Сумма, ₽')).toHaveValue('4 500')
    expect(await save()).toMatchObject({
      amount: 4500,
      discount: 500,
      note: expect.stringMatching(/^Пленка\nСкидка 500\s₽$/),
    })
  })

  it('процентная скидка считается от суммы до скидки', async () => {
    await mountOpen()
    await page.getByRole('button', { name: '%' }).click()
    await page.getByLabelText('Скидка').fill('10')
    await expect.element(page.getByLabelText('Сумма, ₽')).toHaveValue('4 500')
    expect(await save()).toMatchObject({ amount: 4500, discount: 500, note: 'Пленка\nСкидка 10%' })
  })
})
