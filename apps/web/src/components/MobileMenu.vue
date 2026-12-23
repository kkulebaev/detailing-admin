<script setup lang="ts">
import { computed, watch } from 'vue'
import { LogOut, User } from '@lucide/vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerTitle,
} from '@/components/ui/drawer'
import { useSidebar } from '@/components/ui/sidebar'
import { useLogout } from '@/composables/use-logout'
import { appVersion } from '@/lib/app-version'
import { menuItemsFor } from '@/lib/nav-items'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const logout = useLogout()
const { openMobile, setOpenMobile } = useSidebar()
const items = computed(() => menuItemsFor(auth.user?.role))

// Нажатие на пункт закрывает меню само, но «Назад» на Android уводит со страницы мимо него.
watch(
  () => route.fullPath,
  () => setOpenMobile(false),
)

const SWIPE_VAR = '--drawer-swipe-movement-y'
const CLOSE_SHARE = 0.25

// reka закрывает шторку только с половины высоты или резким смахом, и обычный свайп
// возвращал меню на место.
function closeOnSwipe(event: TouchEvent) {
  const drawer = event.currentTarget
  if (!(drawer instanceof HTMLElement) || !drawer.hasAttribute('data-swiping')) return
  const movement = drawer.style.getPropertyValue(SWIPE_VAR)
  if (Number.parseFloat(movement) < drawer.offsetHeight * CLOSE_SHARE) return
  setOpenMobile(false)
  // Обработчик reka сработает следом и обнулит сдвиг: без возврата шторка перед уходом
  // подскочила бы вверх.
  document.addEventListener('touchend', () => drawer.style.setProperty(SWIPE_VAR, movement), {
    once: true,
  })
}

// Через v-bind, потому что типы DrawerContent не знают touchend и @touchend не проходит typecheck.
const swipeListeners = { onTouchend: closeOnSwipe }

const PRESS_CLASS =
  'outline-none transition active:scale-97 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none'
</script>

<template>
  <Drawer :open="openMobile" @update:open="setOpenMobile">
    <DrawerContent
      class="rounded-t-3xl! duration-300 data-[state=closed]:duration-200"
      v-bind="swipeListeners"
    >
      <DrawerTitle class="sr-only">Меню</DrawerTitle>
      <DrawerDescription class="sr-only">Остальные разделы, профиль и выход</DrawerDescription>
      <div class="mx-auto flex min-h-0 w-full max-w-lg flex-col overflow-y-auto pt-4">
        <nav aria-label="Остальные разделы" class="grid grid-cols-2 gap-2 px-4">
          <RouterLink
            v-for="item in items"
            :key="item.to.name"
            :to="item.to"
            :data-active="route.name === item.to.name"
            :class="PRESS_CLASS"
            class="flex h-23 flex-col items-center justify-center gap-2 rounded-2xl bg-muted text-sm font-medium data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
            @click="setOpenMobile(false)"
          >
            <component :is="item.icon" class="size-6.5 stroke-[1.75]" />
            <span>{{ item.label }}</span>
          </RouterLink>
        </nav>
        <DrawerFooter class="gap-1 pb-safe">
          <div class="flex items-center justify-between gap-2">
            <RouterLink
              :to="{ name: 'profile' }"
              :data-active="route.name === 'profile'"
              :class="PRESS_CLASS"
              class="group flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 font-medium"
              @click="setOpenMobile(false)"
            >
              <span
                class="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted group-data-[active=true]:bg-primary group-data-[active=true]:text-primary-foreground"
              >
                <User class="size-5" />
              </span>
              <span class="truncate">{{ auth.displayName || 'Профиль' }}</span>
            </RouterLink>
            <button
              type="button"
              :class="PRESS_CLASS"
              class="flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm text-muted-foreground"
              @click="logout"
            >
              <LogOut class="size-4.5" />
              Выйти
            </button>
          </div>
          <p class="text-center text-xs text-muted-foreground tabular-nums">
            Версия {{ appVersion }}
          </p>
        </DrawerFooter>
      </div>
    </DrawerContent>
  </Drawer>
</template>
