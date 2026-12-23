import { watch } from 'vue'
import type { useQueryCache } from '@pinia/colada'
import { useAuthStore } from '@/stores/auth'

// За рабочий день к вкладкам возвращаются с перерывами: прошлые данные видны сразу, а
// свежие подгружаются в фоне (staleTime остается коротким).
export const QUERY_GC_TIME_MS = 60 * 60 * 1000

// Без очистки следующий вошедший на этом устройстве увидел бы данные прошлого аккаунта,
// в том числе суммы, скрытые от его роли. Именно при входе, а не при выходе: при выходе
// страница еще смонтирована и держит свои запросы.
export function clearCacheOnLogin(cache: ReturnType<typeof useQueryCache>) {
  const auth = useAuthStore()
  watch(
    () => auth.user,
    (user, previous) => {
      if (!user || previous) return
      cache.cancelQueries()
      for (const entry of cache.getEntries()) cache.remove(entry)
    },
    { flush: 'sync' },
  )
}
