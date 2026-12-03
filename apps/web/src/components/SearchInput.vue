<script setup lang="ts">
import { Search, X } from '@lucide/vue'
import { Input } from '@/components/ui/input'

defineProps<{ placeholder: string }>()

const query = defineModel<string>({ required: true })
</script>

<template>
  <div class="relative">
    <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input
      v-model="query"
      type="search"
      class="h-9 pl-9 pr-9 [&::-webkit-search-cancel-button]:appearance-none"
      :placeholder="placeholder"
    />
    <button
      v-if="query"
      type="button"
      aria-label="Очистить поиск"
      class="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground transition-colors hover:text-foreground"
      @click="query = ''"
    >
      <X class="size-4" />
    </button>
  </div>
</template>
