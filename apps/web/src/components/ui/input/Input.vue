<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

const props = defineProps<{
  class?: HTMLAttributes["class"]
  onInput?: (event: Event) => void
  onKeydown?: (event: KeyboardEvent) => void
  onPaste?: (event: ClipboardEvent) => void
  onFocus?: (event: FocusEvent) => void
  autocomplete?: string
} & {
  type?: string
  placeholder?: string
  disabled?: boolean
  maxlength?: number | string
  min?: number | string
  max?: number | string
  step?: number | string
  autocapitalize?: string
  inputmode?: "none" | "text" | "tel" | "url" | "email" | "numeric" | "decimal" | "search"
  autofocus?: boolean
}>()

const nativeAttrs = reactiveOmit(props, "class")

const modelValue = defineModel<string>({ default: '' })
</script>

<template>
  <input
    v-bind="nativeAttrs"
    v-model="modelValue"
    data-slot="input"
    :class="cn(
      'file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 border-input h-9 w-full min-w-0 rounded-md border bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
      'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-3',
      'aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive',
      props.class,
    )"
  >
</template>