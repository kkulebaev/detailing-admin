<script setup lang="ts">
import { ref } from 'vue'
import { toast } from 'vue-sonner'
import { payoutInputSchema, payoutUpdateSchema, type Payout } from '@detailing-admin/shared'
import { calToIso, isoToCal } from '@/lib/date'
import { useMasterEntryForm } from '@/composables/use-master-entry-form'
import { createPayout, updatePayout, type PayoutMutationResult } from '@/lib/salaries-api'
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

type Direction = 'accrual' | 'deduction'

const props = defineProps<{
  open: boolean
  // Если задан, диалог редактирует эту выплату; иначе создает новую.
  editing: Payout | null
  // Целевой мастер. Фиксирован при добавлении из строки и при редактировании
  // (редактирование мастера не меняет). Null в сценарии «добавить из тулбара»,
  // где мастер выбирается из `masters` ниже.
  masterId: number | null
  masterName: string
  // Мастера для выбора в сценарии тулбара — все строки ведомости, а не только
  // со ставкой: выплате ставка не нужна.
  masters?: { id: number; name: string }[]
}>()

const emit = defineEmits<{
  (e: 'update:open', v: boolean): void
  // Несет мастера, к которому попала запись, — из ответа сервера, а не из prop,
  // потому что в сценарии тулбара мастер выбирается в самом диалоге.
  (e: 'saved', masterId: number): void
}>()

// Знак задается этим переключателем и никогда не вводится: `inputmode="numeric"`
// не дает клавиши минуса на Android, а без inputmode включится IME-композиция,
// с которой в других местах борются маски ввода.
const direction = ref<Direction>('accrual')
const amount = ref('')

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
  canPickMaster: () => true,
  fill: () => {
    const e = props.editing
    dateCal.value = e ? isoToCal(e.payoutDate) : undefined
    // Сохраненная сумма со знаком; форма раскладывает ее обратно на направление и
    // модуль, чтобы в поле всегда было положительное число.
    direction.value = e && e.amount < 0 ? 'deduction' : 'accrual'
    amount.value = e ? String(Math.abs(e.amount)) : ''
    note.value = e?.note ?? ''
  },
  emitClose: () => emit('update:open', false),
})

// reka-ui сбрасывает ToggleGroup с одиночным выбором при повторном клике по
// активному пункту — игнорируем пустое значение, чтобы направление не пропало.
function onDirectionChange(v: unknown) {
  if (v === 'accrual' || v === 'deduction') direction.value = v
}

async function submit() {
  fieldErrors.value = {}
  error.value = null

  // Дата выбирается в календаре, а не вводится, поэтому пустое поле значит
  // «еще не выбрана». Если отдать это схеме, она сообщит о формате ГГГГ-ММ-ДД,
  // который пользователь никогда не вводит — триггер показывает
  // ДД.ММ.ГГГГ.
  if (!dateCal.value) {
    fieldErrors.value = { payoutDate: 'Укажите дату' }
    return
  }
  const payoutDate = calToIso(dateCal.value)
  const trimmedNote = note.value.trim()
  // Пустое поле читается здесь как 0, и та же проверка его отклоняет — знак
  // никогда не берется из этого числа, только модуль.
  const magnitude = Number(amount.value)
  if (!Number.isFinite(magnitude) || magnitude <= 0) {
    fieldErrors.value = { amount: 'Укажите сумму больше нуля' }
    return
  }
  const signed = direction.value === 'deduction' ? -magnitude : magnitude

  if (isEdit.value) {
    const parsed = payoutUpdateSchema.safeParse({
      payoutDate,
      amount: signed,
      note: trimmedNote,
    })
    if (!parsed.success) {
      applyIssues(parsed.error.issues)
      return
    }
    submitting.value = true
    try {
      const result = await updatePayout(props.editing!.id, parsed.data)
      handleResult(result, 'Выплата обновлена')
    } catch {
      error.value = 'Не удалось сохранить выплату'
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
  const parsed = payoutInputSchema.safeParse({
    masterId: effectiveMasterId.value,
    payoutDate,
    amount: signed,
    note: trimmedNote,
  })
  if (!parsed.success) {
    applyIssues(parsed.error.issues)
    return
  }
  submitting.value = true
  try {
    const result = await createPayout(parsed.data)
    handleResult(result, 'Выплата добавлена')
  } catch {
    error.value = 'Не удалось сохранить выплату'
  } finally {
    submitting.value = false
  }
}

function handleResult(result: PayoutMutationResult, successMsg: string) {
  if (result.ok) {
    toast.success(successMsg)
    emit('saved', result.payout.masterId)
    emit('update:open', false)
    return
  }
  if (result.error === 'validation') {
    if ('issues' in result) {
      applyIssues(result.issues)
      return
    }
    error.value = 'Неверные данные'
  } else if (result.error === 'not_found') {
    // POST /payouts отвечает 404 только на неизвестного мастера (выплаты еще
    // нет); PATCH — на саму выплату.
    error.value = isEdit.value
      ? 'Выплата не найдена — возможно, была удалена'
      : 'Мастер не найден — возможно, был удален'
  } else if (result.error === 'unavailable') {
    error.value = result.message ?? 'База данных недоступна'
  } else {
    error.value = 'Не удалось сохранить выплату'
  }
}
</script>

<template>
  <Dialog :open="open" @update:open="(v) => emit('update:open', v)">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ isEdit ? 'Редактировать выплату' : 'Добавить выплату' }}</DialogTitle>
        <DialogDescription v-if="pickMaster"> Выберите мастера и укажите сумму </DialogDescription>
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
        <DatePickerField v-model="dateCal" :disabled="submitting" :error="fieldErrors.payoutDate" />

        <!-- Направление -->
        <div class="grid gap-2">
          <Label>Направление</Label>
          <ToggleGroup
            type="single"
            variant="outline"
            :model-value="direction"
            :disabled="submitting"
            @update:model-value="onDirectionChange"
          >
            <ToggleGroupItem value="accrual" aria-label="Начисление"> Начисление </ToggleGroupItem>
            <ToggleGroupItem value="deduction" aria-label="Удержание"> Удержание </ToggleGroupItem>
          </ToggleGroup>
          <p class="text-xs text-muted-foreground">Удержание уменьшает итог за месяц</p>
        </div>

        <!-- Сумма -->
        <div class="grid gap-2">
          <Label for="payout-amount">Сумма ₽</Label>
          <Input
            id="payout-amount"
            v-model="amount"
            type="number"
            inputmode="numeric"
            min="1"
            step="1"
            placeholder="Например: 2000"
            :disabled="submitting"
            autocomplete="off"
          />
          <p v-if="fieldErrors.amount" class="text-sm text-destructive">
            {{ fieldErrors.amount }}
          </p>
        </div>

        <!-- Комментарий -->
        <OptionalNoteField
          id="payout-note"
          v-model="note"
          label="Комментарий"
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
