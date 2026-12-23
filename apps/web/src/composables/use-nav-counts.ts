import { computed } from 'vue'
import { usePendingScheduleRequestsQuery, useUnreadNotificationsQuery } from '@/lib/queries'
import { useAuthStore } from '@/stores/auth'

export function useNavCounts() {
  const auth = useAuthStore()
  const isAdmin = computed(() => auth.isAdmin)
  const { data: pending, refresh: refreshPending } = usePendingScheduleRequestsQuery(isAdmin)
  const { data: unread, refresh: refreshUnread } = useUnreadNotificationsQuery()

  return {
    pendingCount: computed(() => (pending.value?.ok ? pending.value.requests.length : 0)),
    unreadCount: computed(() => (unread.value?.ok ? unread.value.unreadCount : 0)),
    refresh() {
      if (isAdmin.value) void refreshPending()
      void refreshUnread()
    },
  }
}
