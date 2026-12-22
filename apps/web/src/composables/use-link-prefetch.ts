import { useEventListener } from '@vueuse/core'
import { loadRouteLocation, useRouter } from 'vue-router'

// Наведение или касание опережает переход на сотню миллисекунд — этого обычно хватает,
// чтобы чанк страницы успел загрузиться. Один слушатель на документ покрывает все ссылки.
export function useLinkPrefetch() {
  const router = useRouter()

  useEventListener(document, ['pointerover', 'focusin'], (e: Event) => {
    const link = e.target instanceof Element ? e.target.closest('a[href^="/"]') : null
    const href = link?.getAttribute('href')
    if (!href) return
    // Ошибку покажет сам переход: он запросит чанк заново.
    loadRouteLocation(router.resolve(href)).catch(() => {})
  })
}
