import {
  isNavigationFailure,
  NavigationFailureType,
  type RouteLocationNormalized,
  type Router,
} from 'vue-router'

const RELOADED_AT_KEY = 'detailing-admin:stale-chunk-reloaded-at'
const RELOAD_PAUSE_MS = 30_000
const BUILD_CHECK_TIMEOUT_MS = 5000

interface Page {
  open: (url: string) => void
  // Имя входного скрипта меняется с каждой сборкой, поэтому по нему видно, свежая ли вкладка.
  entry: () => string | null | undefined
}

const browserPage: Page = {
  open: (url) => window.location.assign(url),
  entry: () => document.querySelector('script[type="module"][src]')?.getAttribute('src'),
}

// После деплоя чанков прошлой сборки на сервере уже нет, и вкладка, открытая до него,
// не может загрузить ни одну новую страницу. Свежий index.html знает новые имена файлов.
export function reloadOnStaleChunk(router: Router, page: Page = browserPage): void {
  // Перезагружаем по ошибке перехода, а не прямо по событию: Vite шлет его и на фоновую
  // предзагрузку, а она не повод сбрасывать страницу, на которой человек работает.
  const chunkErrors = new WeakSet<Error>()
  window.addEventListener('vite:preloadError', (event) => chunkErrors.add(event.payload))

  let latest: RouteLocationNormalized | undefined
  router.beforeEach((to) => {
    latest = to
  })
  router.afterEach((to, _from, failure) => {
    // Нажатие на уже открытую страницу и отказ уйти с нее завершают переход до beforeEach,
    // но тоже означают, что прошлый переход больше не нужен.
    if (failure && !isNavigationFailure(failure, NavigationFailureType.cancelled)) latest = to
  })
  router.onError(async (error, to) => {
    if (!(error instanceof Error) || !chunkErrors.has(error)) return
    // Чанк вытесненного перехода может упасть, когда человек уже ушел на другую страницу.
    if (to !== latest) return
    const url = router.resolve(to.fullPath).href
    if (!(await hasNewBuild(url, page.entry()))) return
    // Пока шла проверка, человек мог уйти на другую страницу.
    if (to === latest && claimReload()) page.open(url)
  })
}

// Чанк не грузится и при обрыве связи, а перезагрузка тогда заменила бы приложение
// страницей ошибки браузера. navigator.onLine этого не ловит: Wi-Fi без интернета для него
// тоже сеть.
async function hasNewBuild(url: string, entry: string | null | undefined): Promise<boolean> {
  if (!entry) return false
  try {
    const res = await fetch(url, {
      // Заодно обновляет HTTP-кеш, из которого перезагрузка могла бы взять старый index.html.
      cache: 'reload',
      signal: AbortSignal.timeout(BUILD_CHECK_TIMEOUT_MS),
    })
    return res.ok && !(await res.text()).includes(entry)
  } catch {
    return false
  }
}

// Пока деплой переключается, сервер может отдавать то старую, то новую сборку, и без паузы
// вкладка перезагружалась бы по кругу. Срок, а не вечная отметка: перезагрузку можно
// отменить в вопросе о несохраненных данных, и следующая должна сработать.
function claimReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT_KEY))
    // Модуль — на случай, если часы на устройстве перевели назад.
    if (Math.abs(Date.now() - last) < RELOAD_PAUSE_MS) return false
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()))
    return true
  } catch {
    // Без хранилища от цикла не защититься.
    return false
  }
}
