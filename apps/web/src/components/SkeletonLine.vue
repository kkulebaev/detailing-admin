<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from 'cn'

// Занимает ровно одну строку текста с кеглем родителя, поэтому замена на настоящий
// текст не сдвигает соседей. Ширина — классом. Из span, чтобы жить внутри <p>.
const props = defineProps<{ class?: HTMLAttributes['class'] }>()
</script>

<template>
  <span aria-hidden="true" :class="cn('flex h-lh max-w-full items-center', props.class)">
    <span data-slot="skeleton" class="bone h-3/5 w-full rounded-full" />
  </span>
</template>
