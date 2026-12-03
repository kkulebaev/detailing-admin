<script setup lang="ts">
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

defineProps<{
  id: string
  label: string
  disabled: boolean
  error?: string
}>()

const note = defineModel<string>({ required: true })
</script>

<template>
  <div class="grid gap-2">
    <Label :for="id">
      {{ label }} <span class="text-muted-foreground font-normal">(необязательно)</span>
    </Label>
    <Textarea
      :id="id"
      v-model="note"
      rows="2"
      class="[field-sizing:content]"
      :disabled="disabled"
      maxlength="500"
    />
    <p v-if="error" class="text-sm text-destructive">
      {{ error }}
    </p>
  </div>
</template>
