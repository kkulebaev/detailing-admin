<script setup lang="ts">
// Обе иконки на время перехода стоят в одной ячейке grid, а уходящая размывается:
// при обычном crossfade видно два наложенных контура, с blur глаз читает их как
// одну фигуру, которая меняет форму. Нужен key у дочерней иконки (v-if/v-else
// ставит его сам), иначе Transition не заметит смену.
</script>

<template>
  <span
    data-slot="icon-swap"
    class="inline-grid shrink-0 place-items-center *:col-start-1 *:row-start-1"
  >
    <Transition
      enter-active-class="transition-all duration-200 ease-out motion-reduce:transition-none"
      leave-active-class="transition-all duration-200 ease-out motion-reduce:transition-none"
      enter-from-class="opacity-0 blur-xs"
      leave-to-class="opacity-0 blur-xs"
    >
      <slot />
    </Transition>
  </span>
</template>
