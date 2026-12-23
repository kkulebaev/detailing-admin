import { onMounted, onScopeDispose, watch } from 'vue'
import { loadRouteLocation, useRouter } from 'vue-router'
import { useSidebar } from '@/components/ui/sidebar'
import { menuItemsFor, tabItemsFor } from '@/lib/nav-items'
import { useAuthStore } from '@/stores/auth'

// Пока открывается первая страница, канал и процессор нужны ей и анимации заставки.
// Таймер, а не requestIdleCallback: в Safari на iOS его может не быть.
const START_DELAY_MS = 1500

// Чанк с графиками в разы тяжелее остальных, а открывают его редко: он грузится по касанию.
const HEAVY_ROUTES = new Set(['analytics'])

// На телефоне нет наведения, и касание опережает переход слишком мало, поэтому страницы
// из нижней панели грузятся заранее, а страницы из меню — пока выбирают пункт.
export function useTabPrefetch() {
  const router = useRouter()
  const auth = useAuthStore()
  const { isMobile, openMobile } = useSidebar()

  async function load(items: readonly { to: { name: string } }[]) {
    try {
      // По одной, чтобы не отбирать канал у запросов открытой страницы.
      for (const { to } of items) {
        if (!HEAVY_ROUTES.has(to.name)) await loadRouteLocation(router.resolve(to))
      }
    } catch {
      // Ошибку покажет сам переход, а при плохой связи остальные чанки только помешают.
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  onMounted(() => {
    timer = setTimeout(() => {
      if (isMobile.value) void load(tabItemsFor(auth.user?.role))
    }, START_DELAY_MS)
  })
  onScopeDispose(() => clearTimeout(timer))

  watch(openMobile, (open) => {
    if (open) void load(menuItemsFor(auth.user?.role))
  })
}
