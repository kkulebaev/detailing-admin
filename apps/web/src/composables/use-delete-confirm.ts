import { ref, shallowRef, type Ref } from 'vue'

interface Options<T> {
  // Возвращает текст ошибки, чтобы оставить диалог открытым, или null, если удаление
  // завершено (в том числе когда объекта уже не было).
  remove: (target: T) => Promise<string | null>
  refresh: () => Promise<unknown>
  failure: string | ((target: T) => string)
}

export function useDeleteConfirm<T>({ remove, refresh, failure }: Options<T>) {
  const open = ref(false)
  const target: Ref<T | null> = shallowRef<T | null>(null)
  const deleting = ref(false)
  const error = ref<string | null>(null)

  function ask(t: T) {
    target.value = t
    error.value = null
    open.value = true
  }

  function onOpenChange(v: boolean) {
    // target не очищаем: он нужен confirm и тексту диалога, пока идет
    // анимация закрытия. Закрытый диалог скрыт, так что устаревшая цель
    // ничему не мешает до следующего ask().
    open.value = v
  }

  async function confirm() {
    const t = target.value
    if (t === null || deleting.value) return
    error.value = null
    deleting.value = true
    try {
      const message = await remove(t)
      if (message !== null) {
        error.value = message
        return
      }
      open.value = false
      await refresh()
    } catch {
      error.value = typeof failure === 'function' ? failure(t) : failure
    } finally {
      deleting.value = false
    }
  }

  return { open, target, deleting, error, ask, onOpenChange, confirm }
}
