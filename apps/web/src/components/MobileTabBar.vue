<script setup lang="ts">
import { computed } from 'vue'
import { Menu } from '@lucide/vue'
import { RouterLink, useRoute } from 'vue-router'
import NavCountBadge from '@/components/NavCountBadge.vue'
import { useSidebar } from '@/components/ui/sidebar'
import { useNavCounts } from '@/composables/use-nav-counts'
import { tabItemsFor } from '@/lib/nav-items'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const { openMobile, setOpenMobile } = useSidebar()
const { pendingCount, unreadCount } = useNavCounts()

const items = computed(() => tabItemsFor(auth.user?.role))
// Раздел из меню подсвечивает «Еще», иначе на нем не горела бы ни одна вкладка.
const inMenu = computed(() => !items.value.some((item) => item.to.name === route.name))

const TAB_CLASS =
  'group relative flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md text-xs whitespace-nowrap text-muted-foreground outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-accent data-[active=true]:font-semibold data-[active=true]:text-foreground'
const PILL_CLASS = 'flex h-7 w-12 items-center justify-center rounded-full transition-colors'
</script>

<template>
  <nav
    aria-label="Основные разделы"
    class="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
  >
    <!-- Равные колонки держат «Новую» по центру, но уже 360px соседние подписи слипаются. -->
    <div class="mx-auto grid max-w-lg grid-flow-col auto-cols-auto min-[360px]:auto-cols-fr">
      <RouterLink
        v-for="item in items"
        :key="item.to.name"
        :to="item.to"
        :data-active="route.name === item.to.name"
        :aria-label="item.shortLabel ? item.label : undefined"
        :class="TAB_CLASS"
      >
        <span
          :class="[
            PILL_CLASS,
            item.primary
              ? 'bg-brand text-white ring-brand ring-offset-2 ring-offset-background group-data-[active=true]:ring-2'
              : 'group-data-[active=true]:bg-foreground/10',
          ]"
        >
          <component :is="item.icon" class="size-5" />
        </span>
        <span>{{ item.shortLabel ?? item.label }}</span>
        <!-- После подписи, чтобы скринридер назвал сначала раздел, а потом число. -->
        <NavCountBadge
          v-if="item.to.name === 'schedule'"
          :count="pendingCount"
          label="заявок на согласование"
          class="absolute top-0.5 left-1/2 ml-1"
        />
        <NavCountBadge
          v-else-if="item.to.name === 'notifications'"
          :count="unreadCount"
          label="непрочитанных"
          class="absolute top-0.5 left-1/2 ml-1"
        />
      </RouterLink>
      <button
        type="button"
        :data-active="inMenu"
        aria-haspopup="dialog"
        :aria-expanded="openMobile"
        :class="TAB_CLASS"
        @click="setOpenMobile(true)"
      >
        <span :class="[PILL_CLASS, 'group-data-[active=true]:bg-foreground/10']">
          <Menu class="size-5" />
        </span>
        <span>Еще</span>
      </button>
    </div>
  </nav>
</template>
