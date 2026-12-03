<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast } from 'vue-sonner'
import {
  selfWorkHoursInputSchema,
  workHoursInputSchema,
  workHoursUpdateSchema,
  minutesToHours,
  type WorkHours,
} from '@detailing-admin/shared'
import { calToIso, isoToCal } from '@/lib/date'
import { useMasterEntryForm } from '@/composables/use-master-entry-form'
import { createWorkHours, updateWorkHours, type WorkHoursMutationResult } from '@/lib/salaries-api'
import { createMyWorkHours, updateMyWorkHours, type MyWorkHoursMutationResult } from '@/lib/me-api'
import FormDialogFooter from '@/components/FormDialogFooter.vue'
import DatePickerField from '@/components/DatePickerField.vue'
import MasterSelectField from '@/components/MasterSelectField.vue'
import OptionalNoteField from '@/components/OptionalNoteField.vue'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const props = defineProps<{
  open: boolean
  // Если задан, диалог редактирует эту запись; иначе создает новую.
  editing: WorkHours | null
  // Целевой мастер. Фиксирован при добавлении из строки и при редактировании
  // (редактирование не меняет мастера и не перефиксирует ставку). Null в сценарии
  // «добавить из тулбара», где мастер выбирается из `masters` ниже.
  masterId: number | null
  masterName: string
  // Мастера для выбора в сценарии тулбара — только со ставкой, ведь без нее
  // часы не внести. Игнорируется, когда masterId фиксирован.
  masters?: { id: number; name: string }[]
  // «Мои часы»: собственные часы сотрудника. Сервер берет мастера из сессии,
  // а календарь ограничен окном правки (ISO, границы включительно).
  self?: { editableFrom: string; editableTo: string }
}>()

const emit = defineEmits<{
  (e: 'update:open', v: boolean): void
  // Несет мастера, к которому попала запись, — из ответа сервера, а не из prop,
  // потому что в сценарии тулбара мастер выбирается в самом диалоге.
  (e: 'saved', masterId: number): void
}>()

const hours = ref('')

const {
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
} = useMasterEntryForm(props, {
  canPickMaster: () => !props.self,
  fill: () => {
    const e = props.editing
    dateCal.value = e ? isoToCal(e.workDate) : undefined
    hours.value = e ? String(minutesToHours(e.minutes)) : ''
    note.value = e?.note ?? ''
  },
  emitClose: () => emit('update:open', false),
})

const minDate = computed(() => (props.self ? isoToCal(props.self.editableFrom) : undefined))
const maxDate = computed(() => (props.self ? isoToCal(props.self.editableTo) : undefined))

async function submit() {
  fieldErrors.value = {}
  error.value = null

  // Дата выбирается в календаре, а не вводится — пустое поле значит «еще не выбрана»,
  // поэтому отвечаем так, а не даем схеме жаловаться на формат ГГГГ-ММ-ДД,
  // который пользователь никогда не вводит (триггер показывает ДД.ММ.ГГГГ).
  if (!dateCal.value) {
    fieldErrors.value = { workDate: 'Укажите дату' }
    return
  }
  const workDate = calToIso(dateCal.value)
  const hoursNum = Number(hours.value)
  const trimmedNote = note.value.trim()

  if (isEdit.value) {
    const parsed = workHoursUpdateSchema.safeParse({
      workDate,
      hours: hoursNum,
      note: trimmedNote,
    })
    if (!parsed.success) {
      applyIssues(parsed.error.issues)
      return
    }
    submitting.value = true
    try {
      const result = props.self
        ? await updateMyWorkHours(props.editing!.id, parsed.data)
        : await updateWorkHours(props.editing!.id, parsed.data)
      handleResult(result, 'Запись обновлена')
    } catch {
      error.value = 'Не удалось сохранить запись'
    } finally {
      submitting.value = false
    }
    return
  }

  if (props.self) {
    const parsed = selfWorkHoursInputSchema.safeParse({
      workDate,
      hours: hoursNum,
      note: trimmedNote,
    })
    if (!parsed.success) {
      applyIssues(parsed.error.issues)
      return
    }
    submitting.value = true
    try {
      handleResult(await createMyWorkHours(parsed.data), 'Часы добавлены')
    } catch {
      error.value = 'Не удалось сохранить запись'
    } finally {
      submitting.value = false
    }
    return
  }

  if (effectiveMasterId.value == null) {
    fieldErrors.value = { masterId: 'Выберите мастера' }
    error.value = 'Выберите мастера'
    return
  }
  const parsed = workHoursInputSchema.safeParse({
    masterId: effectiveMasterId.value,
    workDate,
    hours: hoursNum,
    note: trimmedNote,
  })
  if (!parsed.success) {
    applyIssues(parsed.error.issues)
    return
  }
  submitting.value = true
  try {
    const result = await createWorkHours(parsed.data)
    handleResult(result, 'Часы добавлены')
  } catch {
    error.value = 'Не удалось сохранить запись'
  } finally {
    submitting.value = false
  }
}

function handleResult(
  result: WorkHoursMutationResult | MyWorkHoursMutationResult,
  successMsg: string,
) {
  if (result.ok) {
    toast.success(successMsg)
    emit('saved', result.hours.masterId)
    emit('update:open', false)
    return
  }
  if (result.error === 'validation') {
    // POST /hours сообщает о невыполненном условии «ставка не задана» литералом reason.
    if ('reason' in result) {
      if (result.reason === 'no_rate') {
        error.value = props.self
          ? 'Ставка еще не задана — обратитесь к администратору'
          : 'Сначала задайте ставку мастеру'
      } else if (result.reason === 'not_linked') {
        error.value = 'Аккаунт не привязан к мастеру — обратитесь к администратору'
      } else {
        error.value = 'Эту дату уже нельзя изменить'
      }
      return
    }
    if ('issues' in result) {
      applyIssues(result.issues)
      return
    }
    error.value = 'Неверные данные'
  } else if (result.error === 'not_found') {
    error.value = 'Запись не найдена — возможно, была удалена'
  } else if (result.error === 'unavailable') {
    error.value = result.message ?? 'База данных недоступна'
  } else {
    error.value = 'Не удалось сохранить запись'
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(v) => emit('update:open', v)">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ isEdit ? 'Редактировать часы' : 'Добавить часы' }}</DialogTitle>
        <DialogDescription v-if="pickMaster">Выберите мастера и заполните часы</DialogDescription>
        <DialogDescription v-else>{{ masterName }}</DialogDescription>
      </DialogHeader>

      <form class="grid gap-4 py-2" @submit.prevent="submit">
        <!-- Мастер (только когда не задан заранее) -->
        <MasterSelectField
          v-if="pickMaster"
          v-model="selectedMasterId"
          :masters="masters ?? []"
          :disabled="submitting"
          :error="fieldErrors.masterId"
        />

        <!-- Дата -->
        <DatePickerField
          v-model="dateCal"
          :min-value="minDate"
          :max-value="maxDate"
          :disabled="submitting"
          :error="fieldErrors.workDate"
        />

        <!-- Часы -->
        <div class="grid gap-2">
          <Label for="work-hours">Часы</Label>
          <Input
            id="work-hours"
            v-model="hours"
            type="number"
            inputmode="decimal"
            min="0.25"
            max="24"
            step="0.25"
            placeholder="Например: 7.5"
            :disabled="submitting"
            autocomplete="off"
          />
          <p v-if="fieldErrors.hours" class="text-sm text-destructive">
            {{ fieldErrors.hours }}
          </p>
        </div>

        <!-- Заметка -->
        <OptionalNoteField
          id="work-note"
          v-model="note"
          label="Заметка"
          :disabled="submitting"
          :error="fieldErrors.note"
        />

        <p v-if="error && Object.keys(fieldErrors).length === 0" class="text-sm text-destructive">
          {{ error }}
        </p>

        <FormDialogFooter
          :submitting="submitting"
          :submit-label="isEdit ? 'Сохранить' : 'Добавить'"
          @cancel="close"
        />
      </form>
    </DialogContent>
  </Dialog>
</template>
