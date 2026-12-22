<script setup lang="ts">
import PendingLabel from '@/components/PendingLabel.vue'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

defineProps<{
  open: boolean
  title: string
  deleting: boolean
  error: string | null
}>()

const emit = defineEmits<{ 'update:open': [boolean]; confirm: [] }>()
</script>

<template>
  <AlertDialog :open="open" @update:open="(v) => emit('update:open', v)">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ title }}</AlertDialogTitle>
        <AlertDialogDescription>
          <slot />
        </AlertDialogDescription>
      </AlertDialogHeader>
      <p v-if="error" class="text-sm text-destructive">{{ error }}</p>
      <AlertDialogFooter>
        <AlertDialogCancel :disabled="deleting">Отмена</AlertDialogCancel>
        <!-- Обычный Button (не AlertDialogAction), чтобы диалог оставался открытым, пока
             запрос не завершится. Намеренно НЕ disabled: у disabled кнопки в фокусе
             focus scope из reka-ui задерживает закрытие на ~1 с — вместо этого двойную
             отправку предотвращает защита от повторного входа в обработчик confirm. -->
        <Button :aria-busy="deleting" :class="{ 'opacity-50': deleting }" @click="emit('confirm')">
          <PendingLabel :pending="deleting">
            Удалить
            <template #pending>Удаление…</template>
          </PendingLabel>
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
