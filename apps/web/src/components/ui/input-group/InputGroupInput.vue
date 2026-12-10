<script setup lang="ts">
import type { HTMLAttributes, InputHTMLAttributes } from "vue"
import { cn } from "cn"
import { Input } from '@/components/ui/input'

const props = defineProps<{
  class?: HTMLAttributes["class"]
} & Pick<InputHTMLAttributes, "type" | "autocomplete">>()

const model = defineModel<string>({ default: '' })
</script>

<template>
  <Input
    v-model="model"
    :type="props.type"
    :autocomplete="props.autocomplete"
    data-slot="input-group-control"
    :class="cn(
      'flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent',
      props.class,
    )"
  />
</template>