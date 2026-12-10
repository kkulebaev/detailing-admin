<script setup lang="ts">
import type { HTMLAttributes, ThHTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
} & Pick<ThHTMLAttributes, "scope" | "colspan">>()

const nativeAttrs = reactiveOmit(props, "class")
</script>

<template>
  <th
    v-bind="nativeAttrs"
    data-slot="table-head"
    :class="cn('text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 *:[[role=checkbox]]:translate-y-0.5', props.class)"
  >
    <slot />
  </th>
</template>