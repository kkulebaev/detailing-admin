import { z } from 'zod'
import {
  dbUnavailableErrorSchema,
  internalErrorSchema,
  notFoundErrorSchema,
  validationErrorSchema,
} from './api.js'
import { MAX_SERVICE_PRICE, type CarClass } from './booking.js'
import { MAX_INT4 } from './int4.js'
import { hasNoNul, NUL_ERROR } from './text.js'

// Схемы доменных объектов — повторяют то, что API сериализует из строк Drizzle.

// У каждого класса кузова (I–IV) своя цена. Фиксированная цена или диапазон
// кодируется полем Max: null → одна фиксированная цена (Min), не null →
// диапазон «Min–Max».
export const pricelistServiceSchema = z.object({
  id: z.number().int(),
  sectionId: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  // Штучная услуга — в форме записи получает счетчик количества.
  countable: z.boolean(),
  // Сколько минут занимает услуга (у штучной — одна единица); null — не задано.
  durationMinutes: z.number().int().nullable(),
  priceClass1Min: z.number(),
  priceClass1Max: z.number().nullable(),
  priceClass2Min: z.number(),
  priceClass2Max: z.number().nullable(),
  priceClass3Min: z.number(),
  priceClass3Max: z.number().nullable(),
  priceClass4Min: z.number(),
  priceClass4Max: z.number().nullable(),
})

export const pricelistSectionRowSchema = z.object({
  id: z.number().int(),
  name: z.string(),
})

export const pricelistSectionSchema = pricelistSectionRowSchema.extend({
  services: z.array(pricelistServiceSchema),
})

export type PricelistService = z.infer<typeof pricelistServiceSchema>
export type PricelistSectionRow = z.infer<typeof pricelistSectionRowSchema>
export type PricelistSection = z.infer<typeof pricelistSectionSchema>

export interface PriceRange {
  min: number
  max: number | null
}

type ServicePrices = Pick<
  PricelistService,
  | 'priceClass1Min'
  | 'priceClass1Max'
  | 'priceClass2Min'
  | 'priceClass2Max'
  | 'priceClass3Min'
  | 'priceClass3Max'
  | 'priceClass4Min'
  | 'priceClass4Max'
>

export function servicePriceForClass(svc: ServicePrices, carClass: CarClass): PriceRange {
  switch (carClass) {
    case 1:
      return { min: svc.priceClass1Min, max: svc.priceClass1Max }
    case 2:
      return { min: svc.priceClass2Min, max: svc.priceClass2Max }
    case 3:
      return { min: svc.priceClass3Min, max: svc.priceClass3Max }
    case 4:
      return { min: svc.priceClass4Min, max: svc.priceClass4Max }
  }
}

// Конфликты прайс-листа бывают двух видов: дубль названия раздела и «в разделе
// еще есть услуги» (защита удаления). У услуг бывает только вариант с дублем.
export const pricelistConflictSchema = z.object({
  ok: z.literal(false),
  error: z.literal('conflict'),
  reason: z.union([z.literal('duplicate_name'), z.literal('has_services')]),
})

export const pricelistListResponseSchema = z.union([
  z.object({ ok: z.literal(true), sections: z.array(pricelistSectionSchema) }),
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const pricelistSectionMutationResponseSchema = z.union([
  z.object({ ok: z.literal(true), section: pricelistSectionRowSchema }),
  validationErrorSchema,
  pricelistConflictSchema,
  notFoundErrorSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const pricelistServiceMutationResponseSchema = z.union([
  z.object({ ok: z.literal(true), service: pricelistServiceSchema }),
  validationErrorSchema,
  pricelistConflictSchema,
  notFoundErrorSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const pricelistDeleteResponseSchema = z.union([
  z.object({ ok: z.literal(true) }),
  pricelistConflictSchema,
  notFoundErrorSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

// Схемы уровня провода — без transform, чтобы orval генерировал чистые TS-типы.
// Обработка trim и пустых строк переезжает в обработчик роута.
const requiredPrice = z.number().int().nonnegative().max(MAX_SERVICE_PRICE)

// Многодневные работы (оклейка, керамика) идут десятками часов, но не сотнями.
export const MAX_SERVICE_DURATION_MINUTES = 200 * 60

export const sectionInputSchema = z.object({
  name: z.string().trim().min(1, 'Укажите название раздела').max(120).refine(hasNoNul, NUL_ERROR),
})

export type SectionInput = z.infer<typeof sectionInputSchema>

// Пары имен полей Min/Max для каждого класса кузова — общие для проверки диапазона
// во входной схеме и для потребителей, которым нужно пройти по всем четырем классам.
export const PRICE_CLASS_FIELDS = [
  ['priceClass1Min', 'priceClass1Max'],
  ['priceClass2Min', 'priceClass2Max'],
  ['priceClass3Min', 'priceClass3Max'],
  ['priceClass4Min', 'priceClass4Max'],
] as const

export const serviceInputSchema = z
  .object({
    sectionId: z.number().int().positive('Выберите раздел').max(MAX_INT4),
    name: z.string().trim().min(1, 'Укажите название услуги').max(200).refine(hasNoNul, NUL_ERROR),
    description: z.string().max(2000).refine(hasNoNul, NUL_ERROR).nullable().default(null),
    countable: z.boolean().default(false),
    durationMinutes: z
      .number()
      .int()
      .positive('Время должно быть больше нуля')
      .max(MAX_SERVICE_DURATION_MINUTES, 'Не больше 200 ч')
      .nullable()
      .default(null),
    priceClass1Min: requiredPrice,
    priceClass1Max: requiredPrice.nullable().default(null),
    priceClass2Min: requiredPrice,
    priceClass2Max: requiredPrice.nullable().default(null),
    priceClass3Min: requiredPrice,
    priceClass3Max: requiredPrice.nullable().default(null),
    priceClass4Min: requiredPrice,
    priceClass4Max: requiredPrice.nullable().default(null),
  })
  .superRefine((v, ctx) => {
    for (const [minKey, maxKey] of PRICE_CLASS_FIELDS) {
      const max = v[maxKey]
      if (max !== null && max < v[minKey]) {
        ctx.addIssue({
          code: 'custom',
          path: [maxKey],
          message: 'Максимальная цена не может быть меньше минимальной',
        })
      }
    }
  })

export type ServiceInput = z.infer<typeof serviceInputSchema>

export function formatServiceDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} мин`
  if (m === 0) return `${h} ч`
  return `${h} ч ${m} мин`
}
