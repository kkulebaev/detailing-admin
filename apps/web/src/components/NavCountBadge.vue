<script setup lang="ts">
defineProps<{ count: number; label: string }>()
</script>

<template>
  <span
    v-if="count > 0"
    class="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs leading-none font-semibold text-white tabular-nums"
  >
    <span aria-hidden="true">{{ count > 99 ? '99+' : count }}</span>
    <span class="sr-only">, {{ label }}: {{ count }}</span>
  </span>
</template>
