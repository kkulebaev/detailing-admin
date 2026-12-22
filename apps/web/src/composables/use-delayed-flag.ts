import { onScopeDispose, readonly, ref, watch, type Ref } from 'vue'

// Короче 300 мс индикатор — вспышка, а не информация. А если он уже показан, то
// держится полсекунды: ответ на 310-й миллисекунде иначе дал бы ту же вспышку.
const SHOW_DELAY_MS = 300
const MIN_VISIBLE_MS = 500

export function useDelayedFlag(active: Readonly<Ref<boolean>>): Readonly<Ref<boolean>> {
  const shown = ref(false)
  let shownAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(
    active,
    (isActive) => {
      clearTimeout(timer)
      if (isActive === shown.value) return
      if (isActive) {
        timer = setTimeout(() => {
          shownAt = performance.now()
          shown.value = true
        }, SHOW_DELAY_MS)
        return
      }
      const left = MIN_VISIBLE_MS - (performance.now() - shownAt)
      if (left <= 0) shown.value = false
      else timer = setTimeout(() => (shown.value = false), left)
    },
    { immediate: true },
  )
  onScopeDispose(() => clearTimeout(timer))

  return readonly(shown)
}
