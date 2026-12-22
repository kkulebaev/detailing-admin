<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
  // Массив приходит, когда на строке два обработчика: @keydown.enter и @keydown.space.
  onKeydown?: ((event: KeyboardEvent) => void) | ((event: KeyboardEvent) => void)[]
} & { title?: string }>()

// Vue принимает массив обработчиков и на <tr>, но в типах HTML-атрибутов его нет.
const nativeAttrs: Record<string, unknown> = reactiveOmit(props, "class")
</script>

<template>
  <tr
    v-bind="nativeAttrs"
    data-slot="table-row"
    :class="cn('hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors', props.class)"
  >
    <slot />
  </tr>
</template>