import { OpenAPIHono, createRoute, z } from '@hono/zod-openapi'
import {
  StatusCodes,
  dbUnavailableErrorSchema,
  teamChatStatusOkSchema,
  telegramBotUnavailableErrorSchema,
  telegramLinkOkSchema,
} from '@detailing-admin/shared'
import {
  createTeamChatLinkToken,
  getTeamChat,
  leaveTeamChat,
  unlinkTeamChat,
} from '../notifications/team-chat.js'
import { getBotUsername } from '../notifications/telegram-poller.js'
import {
  assignRequestId,
  defaultValidationHook,
  jsonResponse,
  respDbUnavailable,
  respInternal,
} from '../openapi.js'

// Общий чат студии; guard в server.ts пускает только админа.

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
    assignRequestId(c)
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
  })
  .openapi(linkRoute, async (c) => {
    assignRequestId(c)
    const username = getBotUsername()
    if (username === null) {
      return c.json(
        { ok: false as const, error: 'bot_unavailable' as const },
        StatusCodes.SERVICE_UNAVAILABLE,
      )
    }
    const token = await createTeamChatLinkToken(c.get('user').sub)
    return c.json(
      { ok: true as const, url: `https://t.me/${username}?startgroup=${token}` },
      StatusCodes.OK,
    )
  })
  .openapi(unlinkRoute, async (c) => {
    assignRequestId(c)
    const chatId = await unlinkTeamChat()
    // Мимо ответа: группа уже отключена, а Telegram может отвечать секундами.
    if (chatId !== null) void leaveTeamChat(chatId, 'Уведомления о записях отключены')
    return c.json({ ok: true as const }, StatusCodes.OK)
  })

export default router
