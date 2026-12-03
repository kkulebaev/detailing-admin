import { computed, ref, shallowRef, watch } from 'vue'
import type { DateValue } from 'reka-ui'
import { fieldErrorsByField } from '@/lib/form-errors'

interface EntryFormProps {
  open: boolean
  editing: object | null
  masterId: number | null
}

interface Options {
  // Можно ли вообще выбирать мастера в этом диалоге, когда он не задан заранее.
  canPickMaster: () => boolean
  // Заполняет поля формы при каждом открытии диалога.
  fill: () => void
  emitClose: () => void
}

// Общее состояние диалогов часов и выплат: мастер, дата, заметка и ошибки.
export function useMasterEntryForm(
  props: EntryFormProps,
  { canPickMaster, fill, emitClose }: Options,
) {
  const isEdit = computed(() => props.editing !== null)
  // Сценарий тулбара: мастер не задан → показываем выбор. Редактирование
  // и добавление из строки его фиксируют.
  const pickMaster = computed(() => canPickMaster() && !isEdit.value && props.masterId == null)
  const selectedMasterId = ref<number | null>(null)
  const effectiveMasterId = computed(() => props.masterId ?? selectedMasterId.value)

  // shallowRef сохраняет #private-поле CalendarDate (UnwrapRef из Vue его срезает).
  const dateCal = shallowRef<DateValue | undefined>(undefined)
  const note = ref('')

  const submitting = ref(false)
  const error = ref<string | null>(null)
  const fieldErrors = ref<Record<string, string>>({})

  watch(
    () => props.open,
    (v) => {
      if (!v) return
      error.value = null
      fieldErrors.value = {}
      selectedMasterId.value = null
      fill()
    },
  )

  function applyIssues(
    issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
  ) {
    fieldErrors.value = fieldErrorsByField(issues)
    error.value = issues[0]?.message ?? 'Проверьте заполнение полей'
  }

  function close() {
    if (submitting.value) return
    emitClose()
  }

  return {
    isEdit,
    pickMaster,
    selectedMasterId,
    effectiveMasterId,
    dateCal,
    note,
    submitting,
    error,
    fieldErrors,
    applyIssues,
    close,
  }
}
