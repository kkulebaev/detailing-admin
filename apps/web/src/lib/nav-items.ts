import type { Component } from 'vue'
import {
  BarChart3,
  Bell,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  Clock,
  Plus,
  ReceiptText,
  Users,
  Wallet,
  Wrench,
} from '@lucide/vue'
import type { Role } from '@detailing-admin/shared'

interface NavItem {
  to: { name: string }
  label: string
  icon: Component
  roles: readonly Role[]
}

interface TabItem extends NavItem {
  // Главное действие: залитая кнопка с «+» без подписи.
  primary?: boolean
}

const BOOKING: NavItem = {
  to: { name: 'booking' },
  label: 'Новая запись',
  icon: CalendarPlus,
  roles: ['admin', 'booker'],
}
const BOOKINGS: NavItem = {
  to: { name: 'bookings' },
  label: 'Записи',
  icon: ClipboardList,
  roles: ['admin', 'booker', 'employee'],
}
const SCHEDULE: NavItem = {
  to: { name: 'schedule' },
  label: 'График',
  icon: CalendarDays,
  roles: ['admin', 'booker', 'employee'],
}
const SALARIES: NavItem = {
  to: { name: 'salaries' },
  label: 'Зарплаты',
  icon: Wallet,
  roles: ['admin'],
}
const MY_HOURS: NavItem = {
  to: { name: 'employee' },
  label: 'Мои часы',
  icon: Clock,
  roles: ['booker', 'employee'],
}

// Сотрудники видят список записей, график и свои часы, букер дополнительно получает
// форму записи; все остальное — только для админа.
const NAV_ITEMS: readonly NavItem[] = [
  BOOKING,
  BOOKINGS,
  { to: { name: 'clients' }, label: 'Клиенты', icon: Users, roles: ['admin'] },
  { to: { name: 'pricelist' }, label: 'Прайс', icon: ReceiptText, roles: ['admin'] },
  { to: { name: 'masters' }, label: 'Мастера', icon: Wrench, roles: ['admin'] },
  SCHEDULE,
  SALARIES,
  { to: { name: 'analytics' }, label: 'Аналитика', icon: BarChart3, roles: ['admin'] },
  MY_HOURS,
]

// Место в панели ограничено, поэтому «Мои часы» букера остаются в «Еще»:
// по центру у него стоит создание записи.
const TAB_ITEMS: readonly TabItem[] = [
  BOOKINGS,
  SCHEDULE,
  { ...BOOKING, icon: Plus, primary: true },
  { ...MY_HOURS, roles: ['employee'] },
  SALARIES,
  // У админа это место занимают «Зарплаты», а уведомления открывает колокольчик в шапке.
  {
    to: { name: 'notifications' },
    label: 'Уведомления',
    icon: Bell,
    roles: ['booker', 'employee'],
  },
]

function forRole<T extends NavItem>(items: readonly T[], role: Role | undefined): T[] {
  return role ? items.filter((item) => item.roles.includes(role)) : []
}

export const navItemsFor = (role: Role | undefined) => forRole(NAV_ITEMS, role)
export const tabItemsFor = (role: Role | undefined) => forRole(TAB_ITEMS, role)

/** Меню «Еще» на телефоне: только то, чего нет в нижней панели. */
export function menuItemsFor(role: Role | undefined): NavItem[] {
  const tabs = new Set(tabItemsFor(role).map((item) => item.to.name))
  return navItemsFor(role).filter((item) => !tabs.has(item.to.name))
}
