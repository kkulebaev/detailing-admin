import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import type { Context } from 'hono'
import {
  StatusCodes,
  dbUnavailableErrorSchema,
  teamChatStatusOkSchema,
  telegramBotUnavailableErrorSchema,
  telegramLinkOkSchema,
} from '@detailing-admin/shared'
import { isDbReady } from '../boot.js'
import {
  createTeamChatLinkToken,
  getTeamChat,
  leaveTeamChat,
  unlinkTeamChat,
} from '../notifications/team-chat.js'
import { getBotUsername } from '../notifications/telegram-poller.js'
import {
  assignRequestId,
  dbUnavailable,
  defaultValidationHook,
  internalError,
  jsonResponse,
  respDbUnavailable,
  respInternal,
} from '../openapi.js'

// Общий чат студии; guard в server.ts пускает только админа.

const internal = (c: Context, event: string, requestId: string, err: unknown) =>
  internalError(c, 'Team chat request failed', event, requestId, err)

const statusRoute = createRoute({
  method: 'get',
  path: '/',
  tags: ['team-chat'],
  responses: {
    200: jsonResponse('Connected team chat, if any', teamChatStatusOkSchema),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const linkRoute = createRoute({
  method: 'post',
  path: '/link',
  tags: ['team-chat'],
  responses: {
    200: jsonResponse('One-time deep link that adds the bot to a group', telegramLinkOkSchema),
    500: respInternal,
    503: {
      description: 'Database or bot unavailable',
      content: {
        'application/json': {
          schema: z.union([dbUnavailableErrorSchema, telegramBotUnavailableErrorSchema]),
        },
      },
    },
  },
})

const unlinkRoute = createRoute({
  method: 'delete',
  path: '/',
  tags: ['team-chat'],
  responses: {
    200: jsonResponse(
      'Team chat disconnected (no-op when none)',
      z.object({ ok: z.literal(true) }),
    ),
    500: respInternal,
    503: respDbUnavailable,
  },
})

const router = new OpenAPIHono({ defaultHook: defaultValidationHook })
  .openapi(statusRoute, async (c) => {
    const requestId = assignRequestId(c)
    if (!isDbReady()) return dbUnavailable(c)
    try {
      const chat = await getTeamChat()
      return c.json(
        {
          ok: true as const,
          chat: chat && {
            title: chat.title,
            linkedAt: chat.linkedAt.toISOString(),
            linkedByName: chat.linkedByName,
          },
          botAvailable: getBotUsername() !== null,
        },
        StatusCodes.OK,
      )
    } catch (err) {
      return internal(c, 'team_chat.status.error', requestId, err)
    }
  })
  .openapi(linkRoute, async (c) => {
    const requestId = assignRequestId(c)
    if (!isDbReady()) return dbUnavailable(c)
    const username = getBotUsername()
    if (username === null) {
      return c.json(
        { ok: false as const, error: 'bot_unavailable' as const },
        StatusCodes.SERVICE_UNAVAILABLE,
      )
    }
    try {
      const token = await createTeamChatLinkToken(c.get('user').sub)
      return c.json(
        { ok: true as const, url: `https://t.me/${username}?startgroup=${token}` },
        StatusCodes.OK,
      )
    } catch (err) {
      return internal(c, 'team_chat.link.error', requestId, err)
    }
  })
  .openapi(unlinkRoute, async (c) => {
    const requestId = assignRequestId(c)
    if (!isDbReady()) return dbUnavailable(c)
    try {
      const chatId = await unlinkTeamChat()
      // Мимо ответа: группа уже отключена, а Telegram может отвечать секундами.
      if (chatId !== null) void leaveTeamChat(chatId, 'Уведомления о записях отключены')
      return c.json({ ok: true as const }, StatusCodes.OK)
    } catch (err) {
      return internal(c, 'team_chat.unlink.error', requestId, err)
    }
  })

export default router
