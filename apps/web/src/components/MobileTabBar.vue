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
// Раздел из меню подсвечивает «Еще», иначе на нем не горела бы ни одна вкладка. Уведомления
// в меню не бывают: они либо вкладка, либо колокольчик в шапке.
const inMenu = computed(
  () => route.name !== 'notifications' && !items.value.some((item) => item.to.name === route.name),
)

const TAB_CLASS =
  'group relative flex h-15 min-w-0 flex-col items-center justify-center gap-1 rounded-md text-xs whitespace-nowrap text-muted-foreground outline-none transition-[color,opacity] focus-visible:ring-3 focus-visible:ring-ring/50 active:opacity-60 data-[active=true]:font-semibold data-[active=true]:text-foreground motion-reduce:transition-none'
const LINE_CLASS =
  'before:absolute before:-top-px before:h-0.75 before:w-7 before:scale-x-0 before:rounded-b-full before:bg-primary before:transition-transform data-[active=true]:before:scale-x-100 motion-reduce:before:transition-none'
const ICON_CLASS =
  'flex h-6 w-12 items-center justify-center transition-transform group-active:scale-90 motion-reduce:transition-none [&>svg]:size-5.5 [&>svg]:stroke-[1.75] group-data-[active=true]:[&>svg]:stroke-[2.25]'
// Черта вплотную над залитой кнопкой смотрится ее отколовшимся куском, поэтому открытую
// форму показывает обводка.
const PRIMARY_CLASS =
  'flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-transform group-active:scale-95 motion-reduce:transition-none [&>svg]:size-6.5 ring-primary ring-offset-2 ring-offset-background group-data-[active=true]:ring-2'
</script>

<template>
  <nav
    aria-label="Основные разделы"
    class="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
  >
    <!-- Равные колонки держат кнопку записи по центру, но уже 360px соседние подписи слипаются. -->
    <div class="mx-auto grid max-w-lg grid-flow-col auto-cols-auto min-[360px]:auto-cols-fr">
      <RouterLink
        v-for="item in items"
        :key="item.to.name"
        :to="item.to"
        :data-active="route.name === item.to.name"
        :aria-label="item.primary ? item.label : undefined"
        :class="[TAB_CLASS, !item.primary && LINE_CLASS]"
      >
        <span :class="item.primary ? PRIMARY_CLASS : ICON_CLASS">
          <component :is="item.icon" />
        </span>
        <span v-if="!item.primary">{{ item.label }}</span>
        <!-- После подписи, чтобы скринридер назвал сначала раздел, а потом число. -->
        <NavCountBadge
          v-if="item.to.name === 'schedule'"
          :count="pendingCount"
          label="заявок на согласование"
          class="absolute top-1 left-1/2 ml-1.5 ring-2 ring-background"
        />
        <NavCountBadge
          v-else-if="item.to.name === 'notifications'"
          :count="unreadCount"
          label="непрочитанных"
          class="absolute top-1 left-1/2 ml-1.5 ring-2 ring-background"
        />
      </RouterLink>
      <button
        type="button"
        :data-active="inMenu"
        aria-haspopup="dialog"
        :aria-expanded="openMobile"
        :class="[TAB_CLASS, LINE_CLASS]"
        @click="setOpenMobile(true)"
      >
        <span :class="ICON_CLASS"><Menu /></span>
        <span>Еще</span>
      </button>
    </div>
  </nav>
</template>
