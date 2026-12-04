<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { createTeamChatLink, fetchTeamChatStatus, unlinkTeamChat } from '@/lib/notifications-api'
import { openFetchedLink } from '@/lib/open-link'

interface ConnectedChat {
  title: string
  linkedAt: string
  linkedByName: string
}

type State =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; chat: ConnectedChat | null; botAvailable: boolean }

const state = ref<State>({ kind: 'loading' })
const busy = ref(false)
const confirmOpen = ref(false)

async function load() {
  try {
    const res = await fetchTeamChatStatus()
    // Подключенная группа работает и без приема апдейтов, поэтому «недоступно» — только
    // когда подключить нельзя, а подключенной нет.
    if (!res.ok || (!res.chat && !res.botAvailable)) state.value = { kind: 'unavailable' }
    else state.value = { kind: 'ready', chat: res.chat, botAvailable: res.botAvailable }
  } catch {
    state.value = { kind: 'unavailable' }
  }
}

// Привязка завершается в Telegram: вернувшись на вкладку, перечитываем статус.
function onReturn() {
  if (document.visibilityState === 'visible' && !busy.value) void load()
}

onMounted(() => {
  void load()
  document.addEventListener('visibilitychange', onReturn)
  window.addEventListener('focus', onReturn)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onReturn)
  window.removeEventListener('focus', onReturn)
})

function linkedText(chat: ConnectedChat): string {
  const date = new Date(chat.linkedAt).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return `Подключено ${date}, ${chat.linkedByName}`
}

async function connect() {
  if (busy.value) return
  busy.value = true
  try {
    await openFetchedLink(async () => {
      const res = await createTeamChatLink()
      if (res.ok) return res.url
      if (res.error !== 'bot_unavailable') toast.error('Не удалось получить ссылку на Telegram')
      // Подключенную группу не прячем: ее по-прежнему можно отключить.
      else if (state.value.kind === 'ready' && state.value.chat)
        state.value = { ...state.value, botAvailable: false }
      else state.value = { kind: 'unavailable' }
      return null
    })
  } catch {
    toast.error('Не удалось получить ссылку на Telegram')
  } finally {
    busy.value = false
  }
}

async function disconnect() {
  if (busy.value) return
  busy.value = true
  try {
    const res = await unlinkTeamChat()
    if (res.ok) {
      confirmOpen.value = false
      void load()
    } else {
      toast.error('Не удалось отключить группу')
    }
  } catch {
    toast.error('Не удалось отключить группу')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Card>
    <CardHeader>
      <CardTitle>Общий чат студии</CardTitle>
    </CardHeader>
    <CardContent class="grid gap-4">
      <p class="text-sm text-muted-foreground">
        Группа в Telegram, куда приходят все изменения записей. Подключить можно только одну.
      </p>
      <p v-if="state.kind === 'loading'" class="text-sm text-muted-foreground">Загружаем…</p>
      <p v-else-if="state.kind === 'unavailable'" class="text-sm text-muted-foreground">
        Сейчас подключить нельзя.
      </p>
      <template v-else>
        <div v-if="state.chat" class="grid gap-0.5">
          <span class="text-sm font-medium">{{ state.chat.title || 'Группа без названия' }}</span>
          <span class="text-sm text-muted-foreground">{{ linkedText(state.chat) }}</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <template v-if="state.chat">
            <Button v-if="state.botAvailable" variant="outline" :disabled="busy" @click="connect"
              >Сменить группу</Button
            >
            <Button variant="outline" :disabled="busy" @click="confirmOpen = true"
              >Отключить</Button
            >
          </template>
          <Button v-else :disabled="busy" @click="connect">Подключить группу</Button>
        </div>
      </template>
    </CardContent>
  </Card>
  <AlertDialog v-model:open="confirmOpen">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>Отключить группу?</AlertDialogTitle>
        <AlertDialogDescription>
          Бот попрощается и выйдет из группы. Чтобы вернуть, придется подключать заново.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel :disabled="busy">Отмена</AlertDialogCancel>
        <!-- Обычный Button, не disabled: см. ConfirmDeleteDialog, двойной тап гасит busy. -->
        <Button @click="disconnect">{{ busy ? 'Отключаем…' : 'Отключить' }}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
