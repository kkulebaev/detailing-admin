<script setup lang="ts">
defineProps<{ active: boolean; label: string }>()
</script>

<template>
  <Transition name="progress-line">
    <div
      v-if="active"
      role="progressbar"
      :aria-label="label"
      class="progress-line pointer-events-none fixed inset-x-0 top-0 z-60 h-0.5 origin-left bg-primary"
    />
  </Transition>
</template>

<style scoped>
/* Сколько осталось, неизвестно, поэтому полоса замедляется к 90% и доходит до конца
   только по факту. Уход начинается с текущего значения, так что назад она не идет. */
.progress-line {
  transform: scaleX(0.9);
}
.progress-line-enter-active {
  transition: transform 10s cubic-bezier(0.1, 0.7, 0.1, 1);
}
.progress-line-enter-from {
  transform: scaleX(0);
}
.progress-line-leave-active {
  transition:
    transform 200ms ease-out,
    opacity 300ms ease-out 250ms;
}
.progress-line-leave-to {
  transform: scaleX(1);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .progress-line-enter-active,
  .progress-line-leave-active {
    transition: none;
  }
}
</style>
