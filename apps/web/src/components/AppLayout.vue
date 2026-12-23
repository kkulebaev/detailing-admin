<script setup lang="ts">
import { Bell } from '@lucide/vue'
import { RouterLink, useRoute } from 'vue-router'
import AppLogo from '@/components/AppLogo.vue'
import AppSidebar from '@/components/AppSidebar.vue'
import MobileTabBar from '@/components/MobileTabBar.vue'
import NavCountBadge from '@/components/NavCountBadge.vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { useNavCounts } from '@/composables/use-nav-counts'
import { useAuthStore } from '@/stores/auth'

defineProps<{ dimmed: boolean }>()

const auth = useAuthStore()
const route = useRoute()
const { unreadCount } = useNavCounts()
</script>

<template>
  <SidebarProvider>
    <AppSidebar />
    <SidebarInset class="min-w-0 pb-(--tab-bar-height)">
      <header
        class="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur md:hidden"
      >
        <AppLogo class="text-sm" />
        <!-- У остальных ролей уведомления — вкладка нижней панели. -->
        <RouterLink
          v-if="auth.isAdmin"
          :to="{ name: 'notifications' }"
          :data-active="route.name === 'notifications'"
          class="relative -mr-2 ml-auto flex size-11 shrink-0 items-center justify-center rounded-xl outline-none transition-opacity focus-visible:ring-3 focus-visible:ring-ring/50 active:opacity-60 data-[active=true]:bg-muted motion-reduce:transition-none"
        >
          <Bell class="size-5.5 stroke-[1.75]" />
          <span class="sr-only">Уведомления</span>
          <NavCountBadge
            :count="unreadCount"
            label="непрочитанных"
            class="absolute top-0.5 left-1/2 ring-2 ring-background"
          />
        </RouterLink>
      </header>

      <main
        class="page-enter flex min-w-0 flex-1 flex-col transition-opacity duration-200"
        :class="{ 'opacity-60': dimmed }"
        :aria-busy="dimmed"
      >
        <slot />
      </main>
    </SidebarInset>
    <MobileTabBar />
  </SidebarProvider>
</template>
