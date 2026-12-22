import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useDelayedFlag } from '@/composables/use-delayed-flag'

// Дольше самой поздней строки в утилите `handoff` (120 мс задержки + 320 мс анимации).
const HANDOFF_MS = 500

// `showSkeleton` истинен с первого кадра загрузки: скелетон сразу занимает место
// контента, а проявляется позже — задержку держит CSS-утилита `bone`. Без этого до
// появления скелетона успевали мелькнуть нули и «список пуст».
// `handoff` включается, только если скелетон успели увидеть: быстрый ответ и смена
// страницы списка показывают строки без анимации.
export function useSkeleton(loading: Readonly<Ref<boolean>>) {
  const visible = useDelayedFlag(loading)
  const showSkeleton = computed(() => loading.value || visible.value)

  const handoff = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(visible, (isVisible) => {
    clearTimeout(timer)
    handoff.value = !isVisible
    if (!isVisible) timer = setTimeout(() => (handoff.value = false), HANDOFF_MS)
  })
  onScopeDispose(() => clearTimeout(timer))

  return { showSkeleton, handoff }
}
