<script setup lang="ts">
defineProps<{ active: boolean }>()
</script>

<template>
  <Transition name="route-progress">
    <div
      v-if="active"
      role="progressbar"
      aria-label="Загрузка страницы"
      class="route-progress pointer-events-none fixed inset-x-0 top-0 z-60 h-0.5 origin-left bg-primary"
    />
  </Transition>
</template>

<style scoped>
/* Сколько осталось, неизвестно, поэтому полоса замедляется к 90% и доходит до конца
   только по факту. Уход начинается с текущего значения, так что назад она не идет. */
.route-progress {
  transform: scaleX(0.9);
}
.route-progress-enter-active {
  transition: transform 10s cubic-bezier(0.1, 0.7, 0.1, 1);
}
.route-progress-enter-from {
  transform: scaleX(0);
}
.route-progress-leave-active {
  transition:
    transform 200ms ease-out,
    opacity 300ms ease-out 250ms;
}
.route-progress-leave-to {
  transform: scaleX(1);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .route-progress-enter-active,
  .route-progress-leave-active {
    transition: none;
  }
}
</style>
