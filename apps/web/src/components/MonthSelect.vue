<script setup lang="ts">
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

defineProps<{ options: { value: string; label: string }[] }>()

const month = defineModel<string>({ required: true })
</script>

<template>
  <div class="flex w-full flex-col gap-1 sm:w-auto">
    <span class="text-xs text-muted-foreground">Месяц</span>
    <Select v-model="month">
      <SelectTrigger size="sm" class="w-full sm:w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem v-for="mo in options" :key="mo.value" :value="mo.value">
          {{ mo.label }}
        </SelectItem>
      </SelectContent>
    </Select>
  </div>
</template>
