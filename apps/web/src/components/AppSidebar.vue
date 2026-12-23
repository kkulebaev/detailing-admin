<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { Bell, LogOut, User } from '@lucide/vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useIntervalFn } from '@vueuse/core'
import AppLogo from '@/components/AppLogo.vue'
import MobileMenu from '@/components/MobileMenu.vue'
import NavCountBadge from '@/components/NavCountBadge.vue'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useNavCounts } from '@/composables/use-nav-counts'
import { appVersion } from '@/lib/app-version'
import { navItemsFor } from '@/lib/nav-items'
import { registerServiceWorker, setAppBadge } from '@/lib/push'
import { useAuthStore } from '@/stores/auth'

// Общий вид активного состояния для всех пунктов сайдбара (навигация + профиль в футере):
// по умолчанию активный SidebarMenuButton — бледный акцент, а нам нужно, чтобы
// выбранный пункт везде выглядел сплошным темным брендовым primary.
const ACTIVE_CLASS =
  'transition-colors data-[active=true]:bg-sidebar-primary data-[active=true]:text-sidebar-primary-foreground data-[active=true]:font-semibold data-[active=true]:hover:bg-sidebar-primary data-[active=true]:hover:text-sidebar-primary-foreground'

const auth = useAuthStore()
const { pendingCount, unreadCount, refresh } = useNavCounts()
// Новые заявки и уведомления не приходят в открытую вкладку сами, а держат ее часами:
// возврат на вкладку colada ловит сама (visibilitychange), а без опроса счетчики
// ждали бы смены фокуса окна.
useIntervalFn(refresh, 60_000)
// Пуш ставит значок числом на момент отправки; прочитанное в приложении должно его гасить.
watch(unreadCount, (count) => setAppBadge(count))

const route = useRoute()
const router = useRouter()
const { isMobile } = useSidebar()
const navItems = computed(() => navItemsFor(auth.user?.role))

// Сайдбар живет ровно столько, сколько сессия, поэтому воркер регистрируется здесь:
// до входа пушам некому приходить. Сообщения воркера слушает main.ts.
onMounted(() => void registerServiceWorker())

async function onLogout() {
  await auth.logout()
  await router.push({ name: 'login' })
}
</script>

<template>
  <MobileMenu v-if="isMobile" @logout="onLogout" />
  <Sidebar v-else>
    <SidebarHeader class="h-14 flex-row items-center border-b border-border px-4">
      <AppLogo class="text-base" />
    </SidebarHeader>
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem v-for="item in navItems" :key="item.label">
              <SidebarMenuButton
                as-child
                size="lg"
                :is-active="route.name === item.to.name"
                :class="ACTIVE_CLASS"
              >
                <RouterLink :to="item.to">
                  <component :is="item.icon" />
                  <span>{{ item.label }}</span>
                  <!-- Внутри ссылки, а не SidebarMenuBadge: тот позиционируется абсолютно
                       под размер кнопки и у пунктов size="lg" уезжал вверх. -->
                  <NavCountBadge
                    v-if="item.to.name === 'schedule'"
                    :count="pendingCount"
                    label="заявок на согласование"
                    class="ml-auto"
                  />
                </RouterLink>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>
    <p class="px-4 py-2 text-xs text-muted-foreground tabular-nums">Версия {{ appVersion }}</p>
    <SidebarFooter class="border-t border-border">
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuButton
            as-child
            :is-active="route.name === 'notifications'"
            :class="ACTIVE_CLASS"
          >
            <RouterLink :to="{ name: 'notifications' }">
              <Bell />
              <span>Уведомления</span>
              <NavCountBadge :count="unreadCount" label="непрочитанных" class="ml-auto" />
            </RouterLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton as-child :is-active="route.name === 'profile'" :class="ACTIVE_CLASS">
            <RouterLink :to="{ name: 'profile' }">
              <User />
              <span class="truncate">{{ auth.displayName || 'Профиль' }}</span>
            </RouterLink>
          </SidebarMenuButton>
        </SidebarMenuItem>
        <SidebarMenuItem>
          <SidebarMenuButton @click="onLogout">
            <LogOut />
            <span>Выйти</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  </Sidebar>
</template>
