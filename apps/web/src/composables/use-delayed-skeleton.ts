import { onUnmounted, ref, watch, type Ref } from 'vue'

// Скелетон появляется с задержкой, чтобы не мелькать, когда загрузка быстрая (<200 мс).
export function useDelayedSkeleton(loading: Ref<boolean>): Ref<boolean> {
  const showSkeleton = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(
    loading,
    (isLoading) => {
      clearTimeout(timer)
      if (isLoading) timer = setTimeout(() => (showSkeleton.value = true), 200)
      else showSkeleton.value = false
    },
    { immediate: true },
  )
  onUnmounted(() => clearTimeout(timer))
  return showSkeleton
}
