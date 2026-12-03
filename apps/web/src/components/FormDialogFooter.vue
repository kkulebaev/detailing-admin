<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'

withDefaults(defineProps<{ submitting: boolean; submitLabel?: string }>(), {
  submitLabel: 'Сохранить',
})

const emit = defineEmits<{ (e: 'cancel'): void }>()
</script>

<template>
  <DialogFooter class="gap-2">
    <Button type="button" variant="ghost" :disabled="submitting" @click="emit('cancel')">
      Отмена
    </Button>
    <Button type="submit" :disabled="submitting">
      {{ submitting ? 'Сохранение…' : submitLabel }}
    </Button>
  </DialogFooter>
</template>
