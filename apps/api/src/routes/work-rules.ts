import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import {
  StatusCodes,
  masterWorkRuleSchema,
  notFoundErrorSchema,
  validationErrorSchema,
  workRulesInputSchema,
} from '@detailing-admin/shared'
import { isDbReady } from '../boot.js'
import { WorkRuleError, listWorkRules, replaceMasterWorkRules } from '../db/work-rules.js'
import { baseLogger } from '../log.js'
import {
  defaultValidationHook,
  jsonResponse,
  respDbUnavailable,
  respInternal,
  dbUnavailable,
  notFound,
  assignRequestId,
  positiveIntParam,
} from '../openapi.js'

const masterIdParamSchema = z.object({
  masterId: positiveIntParam,
})

const rulesOk = z.object({ ok: z.literal(true), rules: z.array(masterWorkRuleSchema) })

function internal(c: Context, event: string, requestId: string, err: unknown) {
  baseLogger.error(
    { event, request_id: requestId, message: err instanceof Error ? err.message : String(err) },
    'Work rules request failed',
  )
  return c.json(
    { ok: false as const, error: 'internal' as const },
    StatusCodes.INTERNAL_SERVER_ERROR,
  )
}

const listWorkRulesRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['salaries'],
  responses: {
    200: jsonResponse('Work rules of every active master', rulesOk),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const replaceWorkRulesRoute = createRoute({
  method: 'put',
  path: '/{masterId}',
  tags: ['salaries'],
  request: {
    params: masterIdParamSchema,
    body: { content: { 'application/json': { schema: workRulesInputSchema } } },
  },
  responses: {
    200: jsonResponse('Work rules replaced', rulesOk),
    400: jsonResponse('Validation error or an unknown section/service', validationErrorSchema),
    404: jsonResponse('Master not found or archived', notFoundErrorSchema),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const router = new OpenAPIHono({ defaultHook: defaultValidationHook })
  .openapi(listWorkRulesRoute, async (c) => {
    const requestId = assignRequestId(c)
    if (!isDbReady()) return dbUnavailable(c)
    try {
      const rules = await listWorkRules()
      return c.json({ ok: true as const, rules }, StatusCodes.OK)
    } catch (err) {
      return internal(c, 'work_rules.list.error', requestId, err)
    }
  })
  .openapi(replaceWorkRulesRoute, async (c) => {
    const requestId = assignRequestId(c)
    if (!isDbReady()) return dbUnavailable(c)

    const { masterId } = c.req.valid('param')
    const { rules } = c.req.valid('json')
    try {
      const saved = await replaceMasterWorkRules(masterId, rules)
      baseLogger.info(
        {
          event: 'work_rules.replace',
          request_id: requestId,
          master_id: masterId,
          count: saved.length,
          status: 200,
        },
        'Master work rules replaced',
      )
      return c.json({ ok: true as const, rules: saved }, StatusCodes.OK)
    } catch (err) {
      if (err instanceof WorkRuleError && err.code === 'master_not_found') {
        return notFound(c)
      }
      if (err instanceof WorkRuleError && err.code === 'unknown_target') {
        return c.json(
          {
            ok: false as const,
            error: 'validation' as const,
            issues: [{ path: err.path, message: 'Раздела или услуги уже нет в прайсе' }],
          },
          StatusCodes.BAD_REQUEST,
        )
      }
      return internal(c, 'work_rules.replace.error', requestId, err)
    }
  })

export default router
