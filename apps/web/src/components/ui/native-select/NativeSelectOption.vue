<script setup lang="ts">
import type { HTMLAttributes, OptionHTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{ class?: HTMLAttributes["class"] } & Pick<OptionHTMLAttributes, "value" | "selected">>()

const nativeAttrs = reactiveOmit(props, "class")
</script>

<template>
  <option v-bind="nativeAttrs" data-slot="native-select-option" :class="cn('bg-popover text-popover-foreground', props.class)">
    <slot />
  </option>
</template>