import type { Breadcrumb, ErrorEvent } from '@sentry/hono/node'
import { isPushServiceEndpoint } from '@detailing-admin/shared'

// Токен бота стоит прямо в пути запросов к Bot API, а путь push-эндпоинта и есть
// адрес подписки устройства: ни то ни другое не должно уйти в Sentry.
export function scrubOutgoingUrl(raw: string): string {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return '[unparsable url]'
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '[unparsable url]'
  if (isPushServiceEndpoint(url.href)) return url.origin
  return `${url.origin}${url.pathname.replace(/^\/bot[^/]+/, '/bot[Filtered]')}`
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const url = breadcrumb.data?.url
  if (typeof url !== 'string') return breadcrumb
  return { ...breadcrumb, data: { ...breadcrumb.data, url: scrubOutgoingUrl(url) } }
}

// Drizzle дописывает к тексту ошибки значения параметров, а в них телефоны и имена
// клиентов. Сам запрос остается: в нем только плейсхолдеры.
export function scrubQueryParams(message: string): string {
  return message.replace(/\nparams: [\s\S]*$/, '\nparams: [Filtered]')
}

/** Текст пойманной ошибки для лога: без параметров запроса, но с причиной от Postgres. */
export function errorMessage(err: unknown): string {
  if (!(err instanceof Error)) return String(err)
  const message = scrubQueryParams(err.message)
  return err.cause instanceof Error ? `${message}\ncause: ${err.cause.message}` : message
}

export function scrubErrorEvent(event: ErrorEvent): ErrorEvent {
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubQueryParams(exception.value)
  }
  return event
}
