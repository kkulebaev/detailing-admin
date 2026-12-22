<script setup lang="ts">
import { computed } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { formatAppVersion } from '@/lib/app-version'
import { initials as initialsOf } from '@/lib/initials'
import ProfileNameForm from '@/components/ProfileNameForm.vue'
import ChangePasswordForm from '@/components/ChangePasswordForm.vue'
import NotificationSettingsCard from '@/components/NotificationSettingsCard.vue'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Card, CardContent } from '@/components/ui/card'

const auth = useAuthStore()

const appVersion =
  formatAppVersion(import.meta.env.VITE_COMMIT_SHA, import.meta.env.VITE_BUILT_AT) ??
  (import.meta.env.DEV ? 'для разработки' : 'неизвестна')

// Монограмма из двух букв: первые буквы слов отображаемого имени, иначе
// первые две буквы логина.
const initials = computed(() => initialsOf(auth.displayName))

// Логин показываем подзаголовком, только когда задано настоящее имя — иначе
// displayName и ЕСТЬ логин, и повтор выглядит как дубль.
const secondaryLogin = computed(() =>
  auth.user && auth.displayName !== auth.user.login ? auth.user.login : null,
)
</script>

<template>
  <div class="text-foreground p-4 sm:p-8">
    <div class="mx-auto grid max-w-md gap-6">
      <Card>
        <CardContent class="flex items-center gap-4">
          <Avatar class="size-14">
            <AvatarFallback class="text-lg font-semibold">{{ initials }}</AvatarFallback>
          </Avatar>
          <div class="grid gap-0.5">
            <span class="text-xl font-semibold leading-tight">{{ auth.displayName }}</span>
            <span v-if="secondaryLogin" class="text-sm text-muted-foreground">{{
              secondaryLogin
            }}</span>
          </div>
        </CardContent>
      </Card>

      <ProfileNameForm />

      <NotificationSettingsCard />

      <ChangePasswordForm />

      <p class="text-center text-xs text-muted-foreground tabular-nums">Версия {{ appVersion }}</p>
    </div>
  </div>
</template>
