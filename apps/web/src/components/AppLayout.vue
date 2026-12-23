<script setup lang="ts">
import AppLogo from '@/components/AppLogo.vue'
import AppSidebar from '@/components/AppSidebar.vue'
import MobileTabBar from '@/components/MobileTabBar.vue'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'

defineProps<{ dimmed: boolean }>()
</script>

<template>
  <SidebarProvider>
    <AppSidebar />
    <SidebarInset class="min-w-0 pb-(--tab-bar-height)">
      <header
        class="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur md:hidden"
      >
        <AppLogo class="text-sm" />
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
