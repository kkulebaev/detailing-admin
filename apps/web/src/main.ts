import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { PiniaColada, useQueryCache } from '@pinia/colada'
import { PiniaColadaRetry } from '@pinia/colada-plugin-retry'
import App from './App.vue'
import { router } from './router'
import { useAuthStore } from './stores/auth'
import { setUnauthorizedHandler } from './lib/orval-mutator'
import { listenServiceWorkerMessages } from './lib/push'
import { NOTIFICATIONS_KEY } from './lib/queries'
import { clearCacheOnLogin, QUERY_GC_TIME_MS } from './lib/query-cache'
import { initSentry } from './lib/sentry'
import { initPosthog } from './lib/posthog'
import { leaveSplash } from './lib/splash'
import { reloadOnStaleChunk } from './lib/stale-chunk'
import 'vue-sonner/style.css'
import './styles/globals.css'

const app = createApp(App)
initSentry(app)
app.use(createPinia())
// Сюда как ошибка доходят только обрыв соединения или не-JSON ответ (страница 502
// от прокси): HTTP-ошибки `orvalFetch` возвращает данными `{ ok: false }`, так что
// 401 или 404 никогда не ретраятся. Через colada идут только чтения, поэтому ретрай
// не может задублировать запись.
app.use(PiniaColada, {
  plugins: [PiniaColadaRetry()],
  queryOptions: { gcTime: QUERY_GC_TIME_MS },
})
// До app.use(router): он запускает первую навигацию, а ее чанк тоже может не загрузиться.
reloadOnStaleChunk(router)
app.use(router)

// Подключается здесь, а не внутри orval-mutator.ts: auth-api.ts (и все, что его
// вызывает) лежит ниже этого модуля, а store/router, которым нужно реагировать
// на 401, — выше; статический импорт в любую сторону дал бы
// цикл.
setUnauthorizedHandler(() => {
  useAuthStore().clearSession()
  void router.push({ name: 'login', query: { redirect: router.currentRoute.value.fullPath } })
})

// На уровне приложения, а не в сайдбаре: тап по пушу может прийти на открытую вкладку
// с /login, где сайдбара нет. Без сессии ссылку перехватит guard роутера и вернет на нее
// после входа.
const queryCache = app.runWithContext(() => useQueryCache())
clearCacheOnLogin(queryCache)
listenServiceWorkerMessages({
  navigate: (link) => void router.push(link),
  notification: () => void queryCache.invalidateQueries({ key: NOTIFICATIONS_KEY }),
})

// Монтируем только после того, как завершится первая навигация. Ее guard ждет
// `fetchMe()`, поэтому первая отрисовка — уже итоговый маршрут; без этого
// приложение на один кадр показывает авторизованный лейаут/сайдбар (у START
// location пустой `meta`, и `App.vue` считает его непубличным), пока
// GET /api/auth/me еще в полете, а затем резко переключается на голую страницу /login.
async function mountWhenReady() {
  try {
    await router.isReady()
  } finally {
    app.mount('#app')
    void leaveSplash()
    void initPosthog()
  }
}

void mountWhenReady()
