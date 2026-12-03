import type { Context } from 'hono'
import {
  StatusCodes,
  notFoundErrorSchema,
  scheduleRequestConflictSchema,
} from '@detailing-admin/shared'
import { internalError, jsonResponse } from '../openapi.js'

// Ответы, общие для заявок мастера (`/api/me/schedule-requests`) и их согласования
// админом (`/api/schedule-requests`): обе стороны упираются в одни и те же конфликты.

export const respRequestNotFound = jsonResponse('Request not found', notFoundErrorSchema)
export const respRequestConflict = jsonResponse(
  'A pending request already exists, or the request is already decided',
  scheduleRequestConflictSchema,
)

export function scheduleRequestConflict(c: Context, reason: 'pending_exists' | 'already_decided') {
  return c.json({ ok: false as const, error: 'conflict' as const, reason }, StatusCodes.CONFLICT)
}

export function scheduleRequestInternal(
  c: Context,
  event: string,
  requestId: string,
  err: unknown,
) {
  return internalError(c, 'Schedule request failed', event, requestId, err)
}
