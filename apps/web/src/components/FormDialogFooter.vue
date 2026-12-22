<script setup lang="ts">
import PendingLabel from '@/components/PendingLabel.vue'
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
      <PendingLabel :pending="submitting">
        {{ submitLabel }}
        <template #pending>Сохранение…</template>
      </PendingLabel>
    </Button>
  </DialogFooter>
</template>
