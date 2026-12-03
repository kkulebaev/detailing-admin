import type { Context } from 'hono'
import { z } from '@hono/zod-openapi'
import {
  StatusCodes,
  dbUnavailableErrorSchema,
  internalErrorSchema,
  notFoundErrorSchema,
  validationErrorSchema,
} from '@detailing-admin/shared'
import { baseLogger } from './log.js'

// Единственный источник формы ответа об ошибке валидации, которую отдает
// `defaultHook` в OpenAPIHono, когда не проходит валидация `createRoute`.
// Формат совпадает со старым выводом zValidator: `{ ok:false, error:'validation', issues:[...] }`.
export function defaultValidationHook(
  result: { success: true } | { success: false; error: z.ZodError },
  c: Context,
) {
  if (!result.success) return validationError(c, result.error)
}

export function validationError(c: Context, error: z.ZodError) {
  const issues = error.issues.map((i) => ({
    path: i.path.map((p) => (typeof p === 'symbol' ? String(p) : p)),
    message: i.message,
  }))
  return c.json(
    { ok: false as const, error: 'validation' as const, issues },
    StatusCodes.BAD_REQUEST,
  )
}

// Числовые path- и query-параметры приходят строкой: сначала формат, затем преобразование,
// чтобы `0`, `01` и `1.5` получали 400, а не уходили в БД.
export const positiveIntParam = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform((v) => Number(v))

export const idParamSchema = z.object({ id: positiveIntParam })

export function jsonResponse<T extends z.ZodType>(description: string, schema: T) {
  return { description, content: { 'application/json': { schema } } }
}

export const respValidation = jsonResponse('Validation error', validationErrorSchema)
export const respNotFound = jsonResponse('Not found', notFoundErrorSchema)
export const respDbUnavailable = jsonResponse('Database unavailable', dbUnavailableErrorSchema)
export const respInternal = jsonResponse('Internal server error', internalErrorSchema)

export function assignRequestId(c: Context): string {
  const requestId = crypto.randomUUID()
  c.header('X-Request-Id', requestId)
  return requestId
}

export function dbUnavailable(c: Context) {
  return c.json(
    {
      ok: false as const,
      error: 'unavailable' as const,
      reason: 'not_configured' as const,
      message: 'Database not configured or migrations failed',
    },
    StatusCodes.SERVICE_UNAVAILABLE,
  )
}

export function notFound(c: Context) {
  return c.json({ ok: false as const, error: 'not_found' as const }, StatusCodes.NOT_FOUND)
}

export function studioClosed(c: Context, dates: string[]) {
  return c.json(
    { ok: false as const, error: 'validation' as const, reason: 'studio_closed' as const, dates },
    StatusCodes.BAD_REQUEST,
  )
}

export function internalError(
  c: Context,
  logMessage: string,
  event: string,
  requestId: string,
  err: unknown,
) {
  baseLogger.error(
    {
      event,
      request_id: requestId,
      message: err instanceof Error ? err.message : String(err),
      status: 500,
    },
    logMessage,
  )
  return c.json(
    { ok: false as const, error: 'internal' as const },
    StatusCodes.INTERNAL_SERVER_ERROR,
  )
}
