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

type PulseEvent = 'booking_created' | 'booking_form_error'

// Свойства — только коды и имена полей: Pulse хранит их как есть, а данные клиента
// туда попадать не должны. До загрузки скрипта (и без него в dev) вызов молча
// пропускается — событие не критично.
export function trackEvent(name: PulseEvent, props?: Record<string, string>) {
  window.pulse?.track(name, props)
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
  document.head.append(script)
}
