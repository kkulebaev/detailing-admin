// Формат VITE_PULSE_SITES: `host=siteKey,host=siteKey`. Pulse принимает события только
// с домена сайта и его поддоменов, а админку открывают и напрямую, и через шлюз для РФ,
// поэтому на каждый хост заведен свой сайт в Pulse.
function siteKeyFor(hostname: string, sites: string): string | undefined {
  for (const entry of sites.split(',')) {
    const [host, key] = entry.split('=').map((part) => part.trim())
    if (host === hostname && key) return key
  }
  return undefined
}

type PulseEvent = 'booking_created' | 'booking_form_error' | 'staff_session'

// Сессия становится известна раньше, чем догружается скрипт трекера (он асинхронный),
// поэтому вызовы до загрузки копятся и отправляются в onload. Без скрипта (dev, тесты,
// хост без своего сайта) очередь не ведется и вызов ничего не делает.
let pending: [PulseEvent, Record<string, string> | undefined][] | null = null
const MAX_PENDING = 20

// Свойства — только коды и имена полей, плюс логин сотрудника в staff_session: Pulse
// хранит их как есть, а данные клиента туда попадать не должны.
export function trackEvent(name: PulseEvent, props?: Record<string, string>) {
  if (window.pulse) window.pulse.track(name, props)
  else if (pending && pending.length < MAX_PENDING) pending.push([name, props])
}

const SESSION_SENT_KEY = 'pulse_staff_session'
// Pulse узнает посетителя только в пределах суток по часовому поясу сайта, поэтому и
// логин достаточно прислать раз в те же сутки: дальше он виден в ленте посетителя.
const PULSE_SITE_TIMEZONE = 'Europe/Moscow'

function sessionMark(login: string): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: PULSE_SITE_TIMEZONE }).format(new Date())
  return `${login}:${day}`
}

// Pulse не умеет подписывать посетителей, поэтому логин приходит событием.
export function setPulseUser(user: { login: string; role: string } | null) {
  if (!user || (!window.pulse && !pending)) return
  const mark = sessionMark(user.login)
  try {
    if (localStorage.getItem(SESSION_SENT_KEY) === mark) return
    localStorage.setItem(SESSION_SENT_KEY, mark)
  } catch {
    // Без localStorage (приватный режим) лишнее событие безвредно — шлем.
  }
  trackEvent('staff_session', { login: user.login, role: user.role })
}

// Скрипт вставляется из кода, а не тегом в index.html: сайты задаются только при сборке
// для Railway, поэтому dev, тесты и e2e ничего не шлют.
export function initPulse() {
  const sites = import.meta.env.VITE_PULSE_SITES
  if (!sites) return
  const { hostname } = location
  const siteKey = siteKeyFor(hostname, sites)
  if (!siteKey) return
  const script = document.createElement('script')
  script.defer = true
  script.src = 'https://js.ciphera.net/script.js'
  script.dataset.domain = hostname
  script.dataset.siteKey = siteKey
  pending = []
  script.addEventListener('load', () => {
    const queued = pending ?? []
    pending = null
    for (const [name, props] of queued) window.pulse?.track(name, props)
  })
  document.head.append(script)
}
