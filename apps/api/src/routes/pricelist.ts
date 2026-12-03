import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import {
  StatusCodes,
  pricelistConflictSchema,
  pricelistSectionRowSchema,
  pricelistSectionSchema,
  pricelistServiceSchema,
  sectionInputSchema,
  serviceInputSchema,
} from '@detailing-admin/shared'
import type { ServiceInput } from '@detailing-admin/shared'
import { isDbReady } from '../boot.js'
import {
  PricelistError,
  createSection,
  createService,
  deleteSection,
  deleteService,
  listPricelist,
  updateSection,
  updateService,
} from '../db/pricelist.js'
import { baseLogger } from '../log.js'
import {
  defaultValidationHook,
  jsonResponse,
  respValidation,
  respNotFound,
  respDbUnavailable,
  respInternal,
  dbUnavailable,
  notFound,
  internalError,
  assignRequestId,
  idParamSchema,
} from '../openapi.js'

const listOk = z.object({ ok: z.literal(true), sections: z.array(pricelistSectionSchema) })
const sectionMutationOk = z.object({ ok: z.literal(true), section: pricelistSectionRowSchema })
const serviceMutationOk = z.object({ ok: z.literal(true), service: pricelistServiceSchema })
const deleteOk = z.object({ ok: z.literal(true) })

// Обрезка описания и нормализация пустой строки в null, которые раньше жили в
// `.transform()` схемы. Вынесены в обработчик, чтобы orval сгенерировал из
// wire-схемы чистый TS-тип `string | null`.
function normalizeServicePayload(input: ServiceInput): ServiceInput {
  const desc = input.description
  let description: string | null
  if (desc === null) description = null
  else {
    const trimmed = desc.trim()
    description = trimmed.length === 0 ? null : trimmed
  }
  // Вырожденный диапазон (max == min) сохраняется как фиксированная цена, чтобы UI
  // никогда не показывал «5000–5000 ₽».
  const collapse = (min: number, max: number | null) => (max === min ? null : max)
  return {
    ...input,
    description,
    priceClass1Max: collapse(input.priceClass1Min, input.priceClass1Max),
    priceClass2Max: collapse(input.priceClass2Min, input.priceClass2Max),
    priceClass3Max: collapse(input.priceClass3Min, input.priceClass3Max),
    priceClass4Max: collapse(input.priceClass4Min, input.priceClass4Max),
  }
}

function pricelistErrorResponse(c: Context, err: unknown) {
  if (err instanceof PricelistError) {
    if (err.code === 'not_found') {
      return notFound(c)
    }
    return c.json(
      { ok: false as const, error: 'conflict' as const, reason: err.code },
      StatusCodes.CONFLICT,
    )
  }
  baseLogger.error(
    { message: err instanceof Error ? err.message : String(err) },
    'Pricelist mutation failed',
  )
  return c.json(
    { ok: false as const, error: 'internal' as const },
    StatusCodes.INTERNAL_SERVER_ERROR,
  )
}

const respConflict = jsonResponse(
  'Conflict (duplicate name or has services)',
  pricelistConflictSchema,
)

const listPricelistRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['pricelist'],
  responses: {
    200: jsonResponse('Pricelist', listOk),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const createSectionRoute = createRoute({
  method: 'post',
  path: '/sections',
  tags: ['pricelist'],
  request: { body: { content: { 'application/json': { schema: sectionInputSchema } } } },
  responses: {
    201: jsonResponse('Section created', sectionMutationOk),
    400: respValidation,
    404: respNotFound,
    409: respConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const updateSectionRoute = createRoute({
  method: 'patch',
  path: '/sections/{id}',
  tags: ['pricelist'],
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: sectionInputSchema } } },
  },
  responses: {
    200: jsonResponse('Section updated', sectionMutationOk),
    400: respValidation,
    404: respNotFound,
    409: respConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const deleteSectionRoute = createRoute({
  method: 'delete',
  path: '/sections/{id}',
  tags: ['pricelist'],
  request: { params: idParamSchema },
  responses: {
    200: jsonResponse('Section deleted', deleteOk),
    400: respValidation,
    404: respNotFound,
    409: respConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const createServiceRoute = createRoute({
  method: 'post',
  path: '/services',
  tags: ['pricelist'],
  request: { body: { content: { 'application/json': { schema: serviceInputSchema } } } },
  responses: {
    201: jsonResponse('Service created', serviceMutationOk),
    400: respValidation,
    404: respNotFound,
    409: respConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const updateServiceRoute = createRoute({
  method: 'patch',
  path: '/services/{id}',
  tags: ['pricelist'],
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: serviceInputSchema } } },
  },
  responses: {
    200: jsonResponse('Service updated', serviceMutationOk),
    400: respValidation,
    404: respNotFound,
    409: respConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const deleteServiceRoute = createRoute({
  method: 'delete',
  path: '/services/{id}',
  tags: ['pricelist'],
  request: { params: idParamSchema },
  responses: {
    200: jsonResponse('Service deleted', deleteOk),
    400: respValidation,
    404: respNotFound,
    // Общий маппер `pricelistErrorResponse` формально может вернуть 409 для любой
    // `PricelistError`, хотя на практике deleteService никогда не бросает conflict.
    // Объявлен, чтобы сигнатура маршрута принимала union обработчика.
    409: respConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const router = new OpenAPIHono({ defaultHook: defaultValidationHook })
  .openapi(listPricelistRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    try {
      const sectionsWithServices = await listPricelist()
      const servicesCount = sectionsWithServices.reduce((acc, s) => acc + s.services.length, 0)
      baseLogger.info(
        {
          event: 'pricelist.list',
          request_id: requestId,
          sections: sectionsWithServices.length,
          services: servicesCount,
          status: 200,
        },
        'Pricelist listed',
      )
      return c.json({ ok: true as const, sections: sectionsWithServices }, StatusCodes.OK)
    } catch (err) {
      return internalError(c, 'Pricelist query failed', 'pricelist.list.error', requestId, err)
    }
  })
  .openapi(createSectionRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    const { name } = c.req.valid('json')
    try {
      const section = await createSection(name)
      baseLogger.info(
        {
          event: 'pricelist.section.create',
          request_id: requestId,
          section_id: section.id,
          status: 201,
        },
        'Section created',
      )
      return c.json({ ok: true as const, section }, StatusCodes.CREATED)
    } catch (err) {
      return pricelistErrorResponse(c, err)
    }
  })
  .openapi(updateSectionRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    const { id } = c.req.valid('param')
    const { name } = c.req.valid('json')

    try {
      const section = await updateSection(id, name)
      baseLogger.info(
        { event: 'pricelist.section.update', request_id: requestId, section_id: id, status: 200 },
        'Section updated',
      )
      return c.json({ ok: true as const, section }, StatusCodes.OK)
    } catch (err) {
      return pricelistErrorResponse(c, err)
    }
  })
  .openapi(deleteSectionRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    const { id } = c.req.valid('param')

    try {
      await deleteSection(id)
      baseLogger.info(
        { event: 'pricelist.section.delete', request_id: requestId, section_id: id, status: 200 },
        'Section deleted',
      )
      return c.json({ ok: true as const }, StatusCodes.OK)
    } catch (err) {
      return pricelistErrorResponse(c, err)
    }
  })
  .openapi(createServiceRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    const payload = normalizeServicePayload(c.req.valid('json'))
    try {
      const service = await createService(payload)
      baseLogger.info(
        {
          event: 'pricelist.service.create',
          request_id: requestId,
          service_id: service.id,
          section_id: service.sectionId,
          status: 201,
        },
        'Service created',
      )
      return c.json({ ok: true as const, service }, StatusCodes.CREATED)
    } catch (err) {
      return pricelistErrorResponse(c, err)
    }
  })
  .openapi(updateServiceRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    const { id } = c.req.valid('param')
    const payload = normalizeServicePayload(c.req.valid('json'))

    try {
      const service = await updateService(id, payload)
      baseLogger.info(
        {
          event: 'pricelist.service.update',
          request_id: requestId,
          service_id: id,
          section_id: service.sectionId,
          status: 200,
        },
        'Service updated',
      )
      return c.json({ ok: true as const, service }, StatusCodes.OK)
    } catch (err) {
      return pricelistErrorResponse(c, err)
    }
  })
  .openapi(deleteServiceRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    const { id } = c.req.valid('param')

    try {
      await deleteService(id)
      baseLogger.info(
        { event: 'pricelist.service.delete', request_id: requestId, service_id: id, status: 200 },
        'Service deleted',
      )
      return c.json({ ok: true as const }, StatusCodes.OK)
    } catch (err) {
      return pricelistErrorResponse(c, err)
    }
  })

export default router
