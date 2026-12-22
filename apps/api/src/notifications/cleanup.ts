import { lt, sql } from 'drizzle-orm'
import { NOTIFICATION_RETENTION_DAYS } from '@detailing-admin/shared/notifications'
import { isDbReady } from '../boot.js'
import { getDb } from '../db/client.js'
import { notifications } from '../db/schema.js'
import { baseLogger } from '../log.js'
import { errorMessage } from '../sentry-scrub.js'
import { deleteExpiredPushSubscriptions } from './push-subscriptions.js'
import { deleteExpiredLinkTokens } from './telegram-link.js'
import { deleteExpiredTeamChatLinkTokens } from './team-chat.js'
import { deleteOldTeamChatMessages } from './team-chat-outbox.js'

const DAY_MS = 24 * 60 * 60 * 1000

export async function deleteOldNotifications(): Promise<number> {
  const deleted = await getDb()
    .delete(notifications)
    .where(
      lt(
        notifications.createdAt,
        sql`now() - make_interval(days => ${NOTIFICATION_RETENTION_DAYS})`,
      ),
    )
    .returning({ id: notifications.id })
  return deleted.length
}

async function runCleanup(): Promise<void> {
  // Без базы чистить нечего; следующий запуск будет через сутки или после рестарта.
  if (!isDbReady()) return
  try {
    const deleted = await deleteOldNotifications()
    const expiredLinkTokens = await deleteExpiredLinkTokens()
    const expiredPush = await deleteExpiredPushSubscriptions()
    // Последними: сбой таблиц общего чата не должен сорвать чистку подписок.
    const expiredTokens = expiredLinkTokens + (await deleteExpiredTeamChatLinkTokens())
    const teamChatDeleted = await deleteOldTeamChatMessages()
    baseLogger.info(
      {
        event: 'notifications.cleanup',
        deleted,
        expired_tokens: expiredTokens,
        expired_push_subscriptions: expiredPush,
        team_chat_deleted: teamChatDeleted,
      },
      'Old notifications deleted',
    )
  } catch (err) {
    baseLogger.warn(
      {
        event: 'notifications.cleanup_failed',
        message: errorMessage(err),
      },
      'Notifications cleanup failed',
    )
  }
}

/** Запускается из main.ts после serve(), а не из init(): boot.test вызывает настоящий
 * init, а таймер не должен держать процесс vitest. По той же причине unref(). */
export function startNotificationsCleanup(): ReturnType<typeof setInterval> {
  void runCleanup()
  const timer = setInterval(() => void runCleanup(), DAY_MS)
  timer.unref()
  return timer
}
