import type { CaptureResult, PostHog } from 'posthog-js/dist/module.slim.no-external'
import type { UserPublic } from '@detailing-admin/shared'
import { hasPushIntent, isStandalone, notificationPermission } from './push'
import { stripQuery } from './sentry'
import { userName } from './user-name'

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
let login: string | null = null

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

// Тепловая карта группирует точки по адресу, то есть адрес лежит в ключе. После чистки
// ключи могут совпасть (поиск меняет query на каждую букву), тогда точки объединяются.
function stripRecord(record: object): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [rawKey, rawValue] of Object.entries(record)) {
    const key = /^https?:/.test(rawKey) ? stripQuery(rawKey) : rawKey
    const value = stripUrls(rawValue)
    const previous = result[key]
    result[key] = Array.isArray(previous) && Array.isArray(value) ? [...previous, ...value] : value
  }
  return result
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

function deviceProperties() {
  return {
    installed_app: isStandalone(),
    // Одного разрешения браузера мало: в профиле пуши могли выключить, а на общем
    // телефоне их мог включить другой аккаунт.
    push_enabled: login !== null && notificationPermission() === 'granted' && hasPushIntent(login),
    app_version: import.meta.env.VITE_COMMIT_SHA?.slice(0, 7) || 'dev',
  }
}

// Считается на каждое событие, а не через register(): тот стирается при reset() и не
// заметил бы, что пуши включили посреди сессии.
function addDeviceProperties(event: CaptureResult | null): CaptureResult | null {
  return event && { ...event, properties: { ...event.properties, ...deviceProperties() } }
}

// Свойства — только коды и имена полей, без введенных в форму значений.
export function trackEvent(name: AnalyticsEvent, props?: Record<string, string>) {
  run((posthog) => posthog.capture(name, props))
}

// Адрес передается явно: к моменту загрузки SDK пользователь мог уйти на другую страницу.
export function trackPageview(path: string) {
  const props = { $current_url: location.origin + path, $pathname: path, title: document.title }
  run((posthog) => posthog.capture('$pageview', props))
}

// По свойству name PostHog подписывает людей в списках. reset при выходе обязателен:
// иначе действия следующего человека с того же телефона припишутся предыдущему.
export function setPosthogUser(user: UserPublic | null) {
  run((posthog) => {
    login = user?.login ?? null
    if (user) {
      const person = { name: userName(user), role: user.role, ...deviceProperties() }
      posthog.identify(user.login, person)
    } else posthog.reset()
  })
}

export async function initPosthog() {
  if (!token) return
  try {
    const { posthog, extensionClasses } = await import('./posthog-sdk')
    posthog.init(token, {
      api_host: API_HOST,
      ui_host: 'https://eu.posthog.com',
      person_profiles: 'identified_only',
      persistence: 'localStorage',
      extensionClasses,
      autocapture: true,
      capture_pageview: false,
      capture_pageleave: true,
      capture_dead_clicks: true,
      capture_heatmaps: true,
      capture_performance: { web_vitals: true, network_timing: false },
      disable_session_recording: true,
      disable_surveys: true,
      // Запрос флагов идет мимо before_send и унес бы адрес страницы вместе с query.
      advanced_disable_flags: true,
      // Сжатое тело двоичное, а в РФ запрос проходит еще и через API Gateway.
      disable_compression: true,
      before_send: [stripEventUrls, addDeviceProperties],
    })
    client = posthog
    for (const command of queue ?? []) command(posthog)
  } catch {
    // Аналитика не должна мешать работе: чанк могли не отдать сеть или блокировщик.
  } finally {
    queue = null
  }
}
