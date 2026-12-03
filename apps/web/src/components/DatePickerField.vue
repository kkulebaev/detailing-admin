<script setup lang="ts">
import { ref } from 'vue'
import { Calendar as CalendarIcon } from '@lucide/vue'
import type { DateValue } from 'reka-ui'
import { calToDdmmyyyy } from '@/lib/date'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

defineProps<{
  disabled: boolean
  error?: string
  minValue?: DateValue
  maxValue?: DateValue
}>()

const date = defineModel<DateValue | undefined>({ required: true })
const open = ref(false)

function onSelect(d: DateValue | undefined) {
  if (d) date.value = d
  open.value = false
}
</script>

<template>
  <div class="grid gap-2">
    <Label>Дата</Label>
    <Popover v-model:open="open">
      <PopoverTrigger as-child>
        <Button
          type="button"
          variant="outline"
          class="justify-start gap-2 font-normal"
          :disabled="disabled"
        >
          <CalendarIcon class="size-4" />
          <span :class="{ 'text-muted-foreground': !date }">
            {{ date ? calToDdmmyyyy(date) : 'ДД.ММ.ГГГГ' }}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent class="w-auto p-0" align="start">
        <Calendar
          locale="ru-RU"
          :min-value="minValue"
          :max-value="maxValue"
          :model-value="date"
          @update:model-value="onSelect"
        />
      </PopoverContent>
    </Popover>
    <p v-if="error" class="text-sm text-destructive">
      {{ error }}
    </p>
  </div>
</template>
