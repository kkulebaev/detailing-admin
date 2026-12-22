<script setup lang="ts">
import { toRef } from 'vue'
import { useDelayedFlag } from '@/composables/use-delayed-flag'

// Обе подписи лежат в одной ячейке, поэтому ширина кнопки не зависит от того, какая из
// них видна. Быстрый ответ подпись не меняет: ее не успели бы прочитать.
const props = defineProps<{ pending: boolean }>()
const shown = useDelayedFlag(toRef(props, 'pending'))
</script>

<template>
  <span class="grid *:col-start-1 *:row-start-1 *:flex *:items-center *:justify-center *:gap-2">
    <span :class="{ invisible: shown }"><slot /></span>
    <span :class="{ invisible: !shown }"><slot name="pending" /></span>
  </span>
</template>
