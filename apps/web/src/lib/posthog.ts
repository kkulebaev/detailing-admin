import type { CaptureResult, PostHog } from 'posthog-js/dist/module.slim.no-external'
import type { UserPublic } from '@detailing-admin/shared'
import { stripQuery } from './sentry'

type AnalyticsEvent = 'booking_created' | 'booking_form_error'
type Command = (posthog: PostHog) => void

// Свой путь вместо домена PostHog: nginx пересылает его в EU-облако. Напрямую оно может
// быть недоступно из РФ, а блокировщики рекламы режут его домен.
const API_HOST = '/relay'

// Ключ задается только при сборке для Railway, поэтому dev и тесты ничего не шлют.
const token = import.meta.env.VITE_POSTHOG_KEY

// SDK грузится отдельным чанком уже после старта приложения, а сессия и первая страница
// известны раньше: вызовы до загрузки копятся. null — слать некуда.
let queue: Command[] | null = token ? [] : null
let client: PostHog | null = null

function run(command: Command) {
  if (client) command(client)
  else queue?.push(command)
}

function stripUrls(value: unknown): unknown {
  if (typeof value === 'string') return /^https?:/.test(value) ? stripQuery(value) : value
  if (Array.isArray(value)) return value.map(stripUrls)
  if (value && Object.getPrototypeOf(value) === Object.prototype) return stripRecord(value)
  return value
}

function stripRecord(record: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [key, stripUrls(value)]))
}

// SDK сам добавляет адрес страницы и реферер в несколько свойств, а в query лежит поиск по
// имени и телефону клиента, поэтому чистим все адреса, а не список известных ключей.
export function stripEventUrls(event: CaptureResult | null): CaptureResult | null {
  if (!event) return null
  return {
    ...event,
    properties: stripRecord(event.properties),
    ...(event.$set && { $set: stripRecord(event.$set) }),
    ...(event.$set_once && { $set_once: stripRecord(event.$set_once) }),
  }
}

// Свойства — только коды и имена полей: данные клиента в PostHog попадать не должны.
export function trackEvent(name: AnalyticsEvent, props?: Record<string, string>) {
  run((posthog) => posthog.capture(name, props))
}

// Адрес передается явно: к моменту загрузки SDK пользователь мог уйти на другую страницу.
export function trackPageview(path: string) {
  const props = { $current_url: location.origin + path, $pathname: path, title: document.title }
  run((posthog) => posthog.capture('$pageview', props))
}

// Только логин и роль сотрудника. reset при выходе обязателен: иначе действия следующего
// человека с того же телефона припишутся предыдущему.
export function setPosthogUser(user: UserPublic | null) {
  run((posthog) => {
    if (user) posthog.identify(user.login, { role: user.role })
    else posthog.reset()
  })
}

export async function initPosthog() {
  if (!token) return
  try {
    // Урезанная сборка: без записи экрана, автосбора кликов и загрузки чужих скриптов.
    const { default: posthog } = await import('posthog-js/dist/module.slim.no-external')
    posthog.init(token, {
      api_host: API_HOST,
      ui_host: 'https://eu.posthog.com',
      person_profiles: 'identified_only',
      persistence: 'localStorage',
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: true,
      disable_session_recording: true,
      disable_surveys: true,
      // Запрос флагов идет мимо before_send и унес бы адрес страницы вместе с query.
      advanced_disable_flags: true,
      // Сжатое тело двоичное, а в РФ запрос проходит еще и через API Gateway.
      disable_compression: true,
      before_send: stripEventUrls,
    })
    client = posthog
    for (const command of queue ?? []) command(posthog)
  } catch {
    // Аналитика не должна мешать работе: чанк могли не отдать сеть или блокировщик.
  } finally {
    queue = null
  }
}
