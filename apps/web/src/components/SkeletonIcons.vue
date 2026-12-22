<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from 'cn'

// Место под ряд кнопок-иконок: размер кнопки, а виден только значок.
const props = defineProps<{ count: number; itemClass?: HTMLAttributes['class'] }>()
</script>

<template>
  <span
    v-for="i in props.count"
    :key="i"
    aria-hidden="true"
    :class="cn('inline-flex size-8 shrink-0 items-center justify-center', props.itemClass)"
  >
    <span data-slot="skeleton" class="bone size-4 rounded" />
  </span>
</template>
