import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import {
  StatusCodes,
  scheduleRequestRejectInputSchema,
  scheduleRequestsOkSchema,
  studioClosedErrorSchema,
  validationErrorSchema,
} from '@detailing-admin/shared'
import type { AuthTokenClaims } from '../auth/jwt.js'
import { isDbReady } from '../boot.js'
import type { AuditActor } from '../db/audit.js'
import {
  ScheduleRequestError,
  decideScheduleRequest,
  listPendingScheduleRequests,
} from '../db/schedule-requests.js'
import { baseLogger } from '../log.js'
import {
  defaultValidationHook,
  jsonResponse,
  respDbUnavailable,
  respInternal,
  dbUnavailable,
  notFound,
  assignRequestId,
  idParamSchema,
  studioClosed,
} from '../openapi.js'
import {
  respRequestConflict,
  respRequestNotFound,
  scheduleRequestConflict,
  scheduleRequestInternal,
} from './schedule-request-responses.js'

// Согласование заявок на график. Только для админа (guard в server.ts); решить
// заявку может любой админ, первый ответивший.

const actionOk = z.object({ ok: z.literal(true) })

// Общий для одобрения и отказа: оба идут через decide(), а одобрение может
// упереться в выходной студии.
const respDecideValidation = {
  description:
    'Validation error, or the request asks for a working day on a day the studio is closed',
  content: {
    'application/json': { schema: z.union([validationErrorSchema, studioClosedErrorSchema]) },
  },
}

function actorOf(user: AuthTokenClaims): AuditActor {
  return {
    id: user.sub,
    login: user.login,
    name: [user.firstName, user.lastName].filter(Boolean).join(' '),
  }
}

const listRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['schedule-requests'],
  responses: {
    200: jsonResponse('Pending requests of active masters, oldest first', scheduleRequestsOkSchema),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const approveRoute = createRoute({
  method: 'post',
  path: '/{id}/approve',
  tags: ['schedule-requests'],
  request: { params: idParamSchema },
  responses: {
    200: jsonResponse('Request approved and applied to the schedule', actionOk),
    400: respDecideValidation,
    404: respRequestNotFound,
    409: respRequestConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

const rejectRoute = createRoute({
  method: 'post',
  path: '/{id}/reject',
  tags: ['schedule-requests'],
  request: {
    params: idParamSchema,
    body: { content: { 'application/json': { schema: scheduleRequestRejectInputSchema } } },
  },
  responses: {
    200: jsonResponse('Request rejected', actionOk),
    400: respDecideValidation,
    404: respRequestNotFound,
    409: respRequestConflict,
    500: respInternal,
    503: respDbUnavailable,
  },
})

async function decide(
  c: Context,
  id: number,
  decision: { approve: true } | { approve: false; comment: string | null },
) {
  const requestId = assignRequestId(c)
  try {
    await decideScheduleRequest(id, actorOf(c.get('user')), decision)
    baseLogger.info(
      {
        event: decision.approve ? 'schedule_request.approve' : 'schedule_request.reject',
        request_id: requestId,
        schedule_request_id: id,
        status: 200,
      },
      'Schedule request decided',
    )
    return c.json({ ok: true as const }, StatusCodes.OK)
  } catch (err) {
    if (err instanceof ScheduleRequestError) {
      if (err.code === 'not_found') return notFound(c)
      if (err.code === 'already_decided') return scheduleRequestConflict(c, 'already_decided')
      if (err.code === 'studio_closed') return studioClosed(c, err.dates)
    }
    return scheduleRequestInternal(c, 'schedule_request.decide.error', requestId, err)
  }
}

const router = new OpenAPIHono({ defaultHook: defaultValidationHook })
  .openapi(listRoute, async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    try {
      const requests = await listPendingScheduleRequests()
      return c.json({ ok: true as const, requests }, StatusCodes.OK)
    } catch (err) {
      return scheduleRequestInternal(c, 'schedule_requests.list.error', requestId, err)
    }
  })
  .openapi(approveRoute, async (c) => {
    if (!isDbReady()) return dbUnavailable(c)
    return decide(c, c.req.valid('param').id, { approve: true })
  })
  .openapi(rejectRoute, async (c) => {
    if (!isDbReady()) return dbUnavailable(c)
    const { comment } = c.req.valid('json')
    return decide(c, c.req.valid('param').id, { approve: false, comment: comment || null })
  })

export default router
