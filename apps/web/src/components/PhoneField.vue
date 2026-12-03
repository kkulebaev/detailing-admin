<script setup lang="ts">
import type { usePhoneInput } from '@/composables/use-phone-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const props = defineProps<{
  id: string
  phone: ReturnType<typeof usePhoneInput>
  disabled: boolean
  error?: string
}>()

// Объект из composable не меняется за время жизни формы, поэтому его можно разобрать один раз.
const { phoneRaw, onPhoneInput, onPhoneKeydown, onPhonePaste, onClickPastePhone } = props.phone
</script>

<template>
  <div class="grid gap-2">
    <Label :for="id">Телефон</Label>
    <div class="relative">
      <Input
        :id="id"
        type="tel"
        inputmode="tel"
        class="pr-24"
        placeholder="+7 (___) ___-__-__"
        autocomplete="off"
        :disabled="disabled"
        :model-value="phoneRaw"
        @input="onPhoneInput"
        @keydown="onPhoneKeydown"
        @paste="onPhonePaste"
      />
      <button
        type="button"
        aria-label="Вставить номер из буфера обмена"
        class="absolute right-1 top-1/2 -translate-y-1/2 h-8 px-3 inline-flex items-center justify-center rounded-md hover:bg-accent text-muted-foreground text-xs font-medium disabled:opacity-50"
        :disabled="disabled"
        @click="onClickPastePhone"
      >
        Вставить
      </button>
    </div>
    <p v-if="error" class="text-sm text-destructive">
      {{ error }}
    </p>
  </div>
</template>
