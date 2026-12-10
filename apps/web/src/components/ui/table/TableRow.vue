<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
  onKeydown?: (event: KeyboardEvent) => void
} & Pick<HTMLAttributes, "title">>()

const nativeAttrs = reactiveOmit(props, "class")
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