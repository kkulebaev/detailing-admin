import { z } from 'zod'
import {
  notificationReadResponseSchema,
  notificationsListResponseSchema,
  notificationsUnreadResponseSchema,
  pushConfigResponseSchema,
  pushSubscriptionMutationResponseSchema,
  pushSubscriptionStatusResponseSchema,
  telegramLinkResponseSchema,
  telegramStatusResponseSchema,
  telegramUnlinkResponseSchema,
  teamChatStatusResponseSchema,
  type Notification,
  type PushSubscriptionInput,
} from '@detailing-admin/shared'
import { unwrap } from './api-client'
import {
  deleteApiNotificationsPushSubscriptions,
  getApiNotifications,
  getApiNotificationsPushConfig,
  postApiNotificationsPushSubscriptionsCurrent,
  getApiNotificationsUnreadCount,
  postApiNotificationsIdRead,
  postApiNotificationsIdUnread,
  postApiNotificationsPushSubscriptions,
  postApiNotificationsReadAll,
  getApiNotificationsTelegram,
  postApiNotificationsTelegramLink,
  deleteApiNotificationsTelegram,
} from './generated/notifications/notifications'
import {
  deleteApiTeamChat,
  getApiTeamChat,
  postApiTeamChatLink,
} from './generated/team-chat/team-chat'

export type { Notification }

export type NotificationsListResult = z.infer<typeof notificationsListResponseSchema>
type NotificationsUnreadResult = z.infer<typeof notificationsUnreadResponseSchema>
type NotificationReadResult = z.infer<typeof notificationReadResponseSchema>
type PushConfigResult = z.infer<typeof pushConfigResponseSchema>
type PushSubscriptionStatusResult = z.infer<typeof pushSubscriptionStatusResponseSchema>
type PushSubscriptionMutationResult = z.infer<typeof pushSubscriptionMutationResponseSchema>
type TelegramStatusResult = z.infer<typeof telegramStatusResponseSchema>
type TelegramLinkResult = z.infer<typeof telegramLinkResponseSchema>
type TelegramUnlinkResult = z.infer<typeof telegramUnlinkResponseSchema>
type TeamChatStatusResult = z.infer<typeof teamChatStatusResponseSchema>

export function fetchNotifications(
  params: { before?: number } = {},
): Promise<NotificationsListResult> {
  return unwrap<NotificationsListResult>(() =>
    getApiNotifications(params.before === undefined ? {} : { before: String(params.before) }),
  )
}

export function fetchUnreadNotificationsCount(): Promise<NotificationsUnreadResult> {
  return unwrap<NotificationsUnreadResult>(() => getApiNotificationsUnreadCount())
}

export function markNotificationRead(id: number): Promise<NotificationReadResult> {
  return unwrap<NotificationReadResult>(() => postApiNotificationsIdRead(String(id)))
}

export function markNotificationUnread(id: number): Promise<NotificationReadResult> {
  return unwrap<NotificationReadResult>(() => postApiNotificationsIdUnread(String(id)))
}

export function markAllNotificationsRead(): Promise<NotificationReadResult> {
  return unwrap<NotificationReadResult>(() => postApiNotificationsReadAll())
}

export function fetchPushConfig(): Promise<PushConfigResult> {
  return unwrap<PushConfigResult>(() => getApiNotificationsPushConfig())
}

export function savePushSubscription(
  payload: PushSubscriptionInput,
): Promise<PushSubscriptionMutationResult> {
  return unwrap<PushSubscriptionMutationResult>(() =>
    postApiNotificationsPushSubscriptions(payload),
  )
}

export function deletePushSubscription(endpoint: string): Promise<PushSubscriptionMutationResult> {
  return unwrap<PushSubscriptionMutationResult>(() =>
    deleteApiNotificationsPushSubscriptions({ endpoint }),
  )
}

export function fetchPushSubscriptionStatus(
  endpoint: string,
): Promise<PushSubscriptionStatusResult> {
  return unwrap<PushSubscriptionStatusResult>(() =>
    postApiNotificationsPushSubscriptionsCurrent({ endpoint }),
  )
}

export function fetchTelegramStatus(): Promise<TelegramStatusResult> {
  return unwrap<TelegramStatusResult>(() => getApiNotificationsTelegram())
}

export function createTelegramLink(): Promise<TelegramLinkResult> {
  return unwrap<TelegramLinkResult>(() => postApiNotificationsTelegramLink())
}

export function unlinkTelegram(): Promise<TelegramUnlinkResult> {
  return unwrap<TelegramUnlinkResult>(() => deleteApiNotificationsTelegram())
}

export function fetchTeamChatStatus(): Promise<TeamChatStatusResult> {
  return unwrap<TeamChatStatusResult>(() => getApiTeamChat())
}

// Ответы ссылки и отключения устроены как у личного Telegram, схемы общие.
export function createTeamChatLink(): Promise<TelegramLinkResult> {
  return unwrap<TelegramLinkResult>(() => postApiTeamChatLink())
}

export function unlinkTeamChat(): Promise<TelegramUnlinkResult> {
  return unwrap<TelegramUnlinkResult>(() => deleteApiTeamChat())
}
