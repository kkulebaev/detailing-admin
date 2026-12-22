<script setup lang="ts">
import { computed } from 'vue'
import { ConfigProvider } from 'reka-ui'
import { RouterView, useRoute, useRouter } from 'vue-router'
import { toast } from 'vue-sonner'
import { Toaster } from '@/components/ui/sonner'
import AppLayout from '@/components/AppLayout.vue'
import ProgressLine from '@/components/ProgressLine.vue'
import { useLinkPrefetch } from '@/composables/use-link-prefetch'
import { useRoutePending } from '@/composables/use-route-pending'

// /login рендерится без сайдбара и обвязки лейаута — пока сессии нет,
// переходить все равно некуда.
const route = useRoute()
const isPublic = computed(() => route.meta.public === true)

useLinkPrefetch()
const { progress, dimmed } = useRoutePending()
// Чанк страницы мог не загрузиться: без сообщения нажатие выглядело бы проигнорированным.
useRouter().onError(() => {
  toast.error('Не удалось открыть страницу', {
    description: 'Проверьте соединение и попробуйте еще раз',
  })
})
</script>

<template>
  <ConfigProvider :scroll-body="false">
    <Toaster position="top-center" rich-colors />
    <ProgressLine :active="progress" label="Загрузка страницы" />
    <AppLayout v-if="!isPublic" :dimmed="dimmed">
      <RouterView />
    </AppLayout>
    <RouterView v-else />
  </ConfigProvider>
</template>
