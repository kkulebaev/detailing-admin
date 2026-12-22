import { computed, onScopeDispose, ref } from 'vue'
import { isNavigationFailure, NavigationFailureType, useRouter } from 'vue-router'
import { useDelayedFlag } from '@/composables/use-delayed-flag'

export function useRoutePending() {
  const router = useRouter()
  const navigating = ref(false)

  const stops = [
    router.beforeEach(() => {
      navigating.value = true
    }),
    router.afterEach((_to, _from, failure) => {
      // Отмененный переход вытеснен более новым, и тот еще грузится.
      if (isNavigationFailure(failure, NavigationFailureType.cancelled)) return
      navigating.value = false
    }),
    router.onError(() => {
      navigating.value = false
    }),
  ]
  onScopeDispose(() => stops.forEach((stop) => stop()))

  const progress = useDelayedFlag(navigating)
  // Полоса доживает свой минимум, а готовую страницу затемнять уже нельзя.
  const dimmed = computed(() => navigating.value && progress.value)

  return { progress, dimmed }
}
