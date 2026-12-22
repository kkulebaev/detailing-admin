import { computed, type Ref } from 'vue'
import { useDelayedFlag } from '@/composables/use-delayed-flag'

// Прошлый контент остается на экране, пока готовится новый: `progress` ведет полосу
// вверху окна, `dimmed` приглушает устаревшее. Полоса доживает свой минимум, а готовый
// контент затемнять уже нельзя, поэтому флага два.
export function usePending(active: Readonly<Ref<boolean>>) {
  const progress = useDelayedFlag(active)
  const dimmed = computed(() => active.value && progress.value)
  return { progress, dimmed }
}
