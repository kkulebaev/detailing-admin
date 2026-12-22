<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { reactiveOmit } from "@vueuse/core"
import { cn } from "cn"

// Vue склеивает обработчики из v-bind="componentField" и @input в массив.
type Listener<E extends Event> = ((event: E) => void) | ((event: E) => void)[]

const props = defineProps<{
  class?: HTMLAttributes["class"]
  onInput?: Listener<Event>
  onKeydown?: Listener<KeyboardEvent>
  onPaste?: Listener<ClipboardEvent>
  onFocus?: Listener<FocusEvent>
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

// Vue принимает массив обработчиков и на <input>, но в типах HTML-атрибутов его нет.
const nativeAttrs: Record<string, unknown> = reactiveOmit(props, "class")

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