import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import { StatusCodes, accountSchema } from '@detailing-admin/shared'
import { isDbReady } from '../boot.js'
import { listAccounts } from '../db/users.js'
import { baseLogger } from '../log.js'
import {
  defaultValidationHook,
  jsonResponse,
  respDbUnavailable,
  respInternal,
  dbUnavailable,
  internalError,
  assignRequestId,
} from '../openapi.js'

const listOk = z.object({ ok: z.literal(true), accounts: z.array(accountSchema) })

const listAccountsRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['users'],
  responses: {
    200: jsonResponse('Login accounts', listOk),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const router = new OpenAPIHono({ defaultHook: defaultValidationHook }).openapi(
  listAccountsRoute,
  async (c) => {
    const requestId = assignRequestId(c)

    if (!isDbReady()) return dbUnavailable(c)

    try {
      const accounts = await listAccounts()
      baseLogger.info(
        { event: 'users.list', request_id: requestId, count: accounts.length, status: 200 },
        'Accounts listed',
      )
      return c.json({ ok: true as const, accounts }, StatusCodes.OK)
    } catch (err) {
      return internalError(c, 'Accounts query failed', 'users.list.error', requestId, err)
    }
  },
)

export default router
