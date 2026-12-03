<script setup lang="ts">
import { WEEKDAY_SHORT } from '@detailing-admin/shared'

defineProps<{ isClosedWeekday: (weekday: number) => boolean }>()
</script>

<template>
  <div class="mb-2 grid grid-cols-7 gap-1">
    <div
      v-for="(w, i) in WEEKDAY_SHORT"
      :key="w"
      class="text-center text-xs"
      :class="isClosedWeekday(i) ? 'text-destructive/80' : 'text-muted-foreground'"
    >
      {{ w }}
    </div>
  </div>
</template>
