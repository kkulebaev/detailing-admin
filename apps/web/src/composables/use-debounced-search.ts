import { computed, onUnmounted, ref, watch } from 'vue'

// Ручной debounce (вместо refDebounced), чтобы сброс фильтров и адрес страницы могли
// выставить запрос синхронно — иначе запрос еще 300 мс держит устаревшую строку после
// сброса, и таблица мелькает пустым состоянием до загрузки настоящих строк.
export function useDebouncedSearch() {
  const input = ref('')
  const debounced = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(input, (v) => {
    clearTimeout(timer)
    timer = setTimeout(() => (debounced.value = v), 300)
  })
  onUnmounted(() => clearTimeout(timer))

  function setNow(v: string) {
    clearTimeout(timer)
    input.value = v
    debounced.value = v
  }

  // Для useQueryParam: читает примененную строку, а пришедшую из адреса применяет сразу.
  const applied = computed({ get: () => debounced.value, set: setNow })

  return { input, debounced, applied, setNow }
}
