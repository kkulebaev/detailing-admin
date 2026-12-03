<script setup lang="ts">
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

defineProps<{
  masters: { id: number; name: string }[]
  disabled: boolean
  error?: string
}>()

const masterId = defineModel<number | null>({ required: true })
</script>

<template>
  <div class="grid gap-2">
    <Label>Мастер</Label>
    <Select
      :model-value="masterId != null ? String(masterId) : undefined"
      :disabled="disabled"
      @update:model-value="(v) => (masterId = v ? Number(v) : null)"
    >
      <SelectTrigger class="w-full">
        <SelectValue placeholder="Выберите мастера" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem v-for="m in masters" :key="m.id" :value="String(m.id)">
          {{ m.name }}
        </SelectItem>
      </SelectContent>
    </Select>
    <p v-if="error" class="text-sm text-destructive">
      {{ error }}
    </p>
  </div>
</template>
