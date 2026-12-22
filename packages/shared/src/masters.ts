import { z } from 'zod'
import {
  dbUnavailableErrorSchema,
  internalErrorSchema,
  notFoundErrorSchema,
  validationErrorSchema,
} from './api.js'
import { idSchema } from './int4.js'
import { hasNoNul, NUL_ERROR } from './text.js'

// Доменный объект — повторяет строку таблицы `masters` в том виде, как ее сериализует API.
export const masterSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  position: z.number().int(),
  // Аккаунт, который вносит часы за этого мастера в «Мои часы».
  userId: z.string().uuid(),
})

export type Master = z.infer<typeof masterSchema>

// Те же trim/min/max/refine, что у поля мастера в записи — refine защищает от инъекций
// лист — источник истины (никаких ведущих =/+/-/@).
const masterName = z
  .string()
  .trim()
  .min(1, 'Укажите имя мастера')
  .max(120)
  .refine((v) => !/^[=+\-@]/.test(v), 'Недопустимое имя')
  .refine(hasNoNul, NUL_ERROR)
  // Фильтр записей передает несколько мастеров одной строкой через запятую.
  .refine((v) => !v.includes(','), 'Имя не должно содержать запятую')

// Одна схема для POST и PATCH /api/masters/{id}: PATCH — полная замена, не частичная.
export const masterInputSchema = z.object({
  name: masterName,
  userId: z.string({ error: 'Выберите аккаунт' }).uuid('Выберите аккаунт'),
})

export type MasterInput = z.infer<typeof masterInputSchema>

export const reorderInputSchema = z.object({
  ids: z.array(idSchema),
})

export type ReorderInput = z.infer<typeof reorderInputSchema>

// duplicate_user: аккаунт уже привязан к другому мастеру — один аккаунт вносит
// часы ровно за одного мастера. archived_name: имя принадлежит удаленному
// мастеру, чья строка остается в таблице.
export const masterConflictSchema = z.object({
  ok: z.literal(false),
  error: z.literal('conflict'),
  reason: z.union([
    z.literal('duplicate_name'),
    z.literal('archived_name'),
    z.literal('duplicate_user'),
  ]),
})

// invalid_order — ошибка в духе валидации, специфичная для reorder: присланный
// набор id не совпадает с полным набором строк.
const masterInvalidOrderSchema = z.object({
  ok: z.literal(false),
  error: z.literal('validation'),
  reason: z.literal('invalid_order'),
})

export const mastersListResponseSchema = z.union([
  z.object({ ok: z.literal(true), masters: z.array(masterSchema) }),
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const masterMutationResponseSchema = z.union([
  z.object({ ok: z.literal(true), master: masterSchema }),
  validationErrorSchema,
  masterConflictSchema,
  notFoundErrorSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const masterUpdateResponseSchema = z.union([
  z.object({ ok: z.literal(true), master: masterSchema }),
  validationErrorSchema,
  masterConflictSchema,
  notFoundErrorSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const masterDeleteResponseSchema = z.union([
  z.object({ ok: z.literal(true) }),
  notFoundErrorSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])

export const masterReorderResponseSchema = z.union([
  z.object({ ok: z.literal(true), masters: z.array(masterSchema) }),
  validationErrorSchema,
  masterInvalidOrderSchema,
  dbUnavailableErrorSchema,
  internalErrorSchema,
])
