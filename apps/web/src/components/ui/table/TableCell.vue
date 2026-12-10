<script setup lang="ts">
import type { HTMLAttributes, TdHTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
} & Pick<TdHTMLAttributes, "colspan" | "title">>()

const nativeAttrs = reactiveOmit(props, "class")
</script>

<template>
  <td
    v-bind="nativeAttrs"
    data-slot="table-cell"
    :class="
      cn(
        'p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 *:[[role=checkbox]]:translate-y-0.5',
        props.class,
      )
    "
  >
    <slot />
  </td>
</template>