<script setup lang="ts">
import { Input } from '@/components/ui/input'

type DiscountUnit = 'rub' | 'pct'

defineProps<{ unit: DiscountUnit; raw: string; compact?: boolean; disabled?: boolean }>()
const emit = defineEmits<{
  (e: 'input', ev: Event): void
  (e: 'update:unit', u: DiscountUnit): void
}>()
</script>

<template>
  <div class="flex gap-2">
    <div
      class="inline-flex items-center rounded-md border border-input bg-background p-1 shrink-0"
      :class="compact ? 'h-9' : 'h-11'"
    >
      <button
        v-for="u in ['rub', 'pct'] as const"
        :key="u"
        type="button"
        :data-active="unit === u"
        :disabled="disabled"
        class="h-full px-3 rounded-sm text-sm transition-colors hover:bg-accent data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
        @click="emit('update:unit', u)"
      >
        {{ u === 'pct' ? '%' : '₽' }}
      </button>
    </div>
    <div class="relative flex-1">
      <Input
        type="text"
        inputmode="numeric"
        class="pr-8 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        :class="compact ? '' : 'h-11'"
        placeholder="0"
        aria-label="Скидка"
        :model-value="raw"
        :disabled="disabled"
        @input="(e: Event) => emit('input', e)"
      />
      <span class="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        {{ unit === 'pct' ? '%' : '₽' }}
      </span>
    </div>
  </div>
</template>
