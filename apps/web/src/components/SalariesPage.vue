<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, ClockPlus, Coins, Inbox, Pencil } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useMediaQuery } from '@vueuse/core'
import {
  salaryEntryDate,
  type Payout,
  type SalaryEntry,
  type SalaryRow,
  type WorkHours,
} from '@detailing-admin/shared'
import { deletePayout, deleteWorkHours } from '@/lib/salaries-api'
import { useSalariesQuery, useInvalidateSalaries, useInvalidateSalaryEntries } from '@/lib/queries'
import { buildMonthOptions, currentMonthKey, formatMonthAccusative } from '@/lib/month-options'
import { monthParam, useQueryParam } from '@/composables/use-query-param'
import { useDeleteConfirm } from '@/composables/use-delete-confirm'
import { usePending } from '@/composables/use-pending'
import { useSkeleton } from '@/composables/use-skeleton'
import { formatAmount, formatSigned } from '@/lib/money'
import { formatIsoDate } from '@/lib/date'
import { formatHours } from '@/lib/salary-format'
import MasterEntries from './MasterEntries.vue'
import PayoutFormDialog from './PayoutFormDialog.vue'
import RateFormDialog from './RateFormDialog.vue'
import WorkHoursFormDialog from './WorkHoursFormDialog.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import ProgressLine from '@/components/ProgressLine.vue'
import MonthSelect from '@/components/MonthSelect.vue'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import SkeletonLine from '@/components/SkeletonLine.vue'
import SkeletonIcons from '@/components/SkeletonIcons.vue'
import LoadingText from '@/components/LoadingText.vue'
import { boneWidth } from '@/lib/bone-width'
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

const COLUMN_COUNT = 7

// Семь колонок таблицы не помещаются в телефон, поэтому ниже 640px та же строка
// мастера собирается в карточку. Решает только ширина экрана — данные и
// обработчики у обеих раскладок общие.
const isWideScreen = useMediaQuery('(min-width: 640px)')

const monthOptions = buildMonthOptions()
const month = ref(currentMonthKey())
useQueryParam('month', month, monthParam(monthOptions, currentMonthKey))

const invalidateSalaries = useInvalidateSalaries()
const invalidateSalaryEntries = useInvalidateSalaryEntries()

const {
  data: queryData,
  error: queryError,
  asyncStatus,
  isPlaceholderData,
} = useSalariesQuery(month)

const rows = computed<SalaryRow[]>(() => {
  const r = queryData.value
  return r?.ok ? r.rows : []
})

// Месяц, который реально описывают строки на экране; отстает от `month`, пока
// placeholderData держит на экране предыдущий месяц.
const dataMonth = computed(() => (queryData.value?.ok ? queryData.value.month : ''))

// Колонка, ради которой существует страница, суммой в заголовке: то же число,
// что в колонке «Итого», но без прокрутки таблицы.
const monthTotal = computed(() => rows.value.reduce((acc, r) => acc + r.total, 0))

// Скелетон только при самой первой загрузке — при смене месяца прежние строки
// остаются на экране (placeholderData в useSalariesQuery), и `loading` тогда false.
const loading = computed(() => asyncStatus.value === 'loading' && queryData.value === undefined)

const { showSkeleton, handoff } = useSkeleton(loading)

// Другой период или фильтр: на экране еще прошлые данные.
const { progress, dimmed } = usePending(isPlaceholderData)

const isEmpty = computed(
  () =>
    asyncStatus.value !== 'loading' &&
    !showSkeleton.value &&
    !loading.value &&
    rows.value.length === 0,
)

const error = computed<string | null>(() => {
  if (queryError.value) return 'Сетевая ошибка при загрузке зарплат'
  const r = queryData.value
  if (!r || r.ok) return null
  if (r.error === 'unavailable') return r.message || 'База данных недоступна'
  return 'Не удалось загрузить список зарплат'
})

// ── Форматирование ────────────────────────────────────────────────────────────
// "2026-01-22" → "22 января 2026 г."
function formatDate(iso: string): string {
  return formatIsoDate(iso, { day: 'numeric', month: 'long', year: 'numeric' })
}

// ── Диалог ставки ──────────────────────────────────────────────────────────────
const rateDialogOpen = ref(false)
const rateTarget = ref<{ masterId: number; masterName: string; currentRate: number | null }>({
  masterId: 0,
  masterName: '',
  currentRate: null,
})

function openRate(row: SalaryRow) {
  rateTarget.value = {
    masterId: row.masterId,
    masterName: row.masterName,
    currentRate: row.hourlyRate,
  }
  rateDialogOpen.value = true
}

async function onRateSaved() {
  await invalidateSalaries()
}

// ── Раскрываемые подробности по мастеру ────────────────────────────────────────
// Строка мастера раскрывается и показывает его часы и выплаты подстроками прямо
// в таблице (без диалога). Открытыми могут быть несколько; запрос по мастеру
// держит MasterEntries. Итоги в строке мастера живо считаются из `rows`.
const expanded = ref<Set<number>>(new Set())

// Автоматически раскрываем каждого мастера, у которого что-то есть в этом месяце,
// раз на месяц. Ключ — собственный `month` ответа (а не выбранный ref), чтобы
// placeholder-данные прошлого месяца не сработали раньше времени. Ручное
// сворачивание/раскрытие держится до смены месяца. Мастер, у которого выплаты
// взаимно погасились (+2000 и −2000), не раскрывается — payoutsTotal 0 по
// замыслу значит «в этом месяце ничего».
let seededMonth: string | null = null
watch(
  queryData,
  (data) => {
    if (data?.ok && data.month !== seededMonth) {
      seededMonth = data.month
      expanded.value = new Set(
        data.rows.filter((r) => r.totalMinutes > 0 || r.payoutsTotal !== 0).map((r) => r.masterId),
      )
    }
  },
  { immediate: true },
)

// Свернутая строка спрятала бы только что добавленную запись: итоги в строке
// мастера обновились бы, а сама запись осталась бы вне поля зрения.
function ensureExpanded(masterId: number) {
  if (expanded.value.has(masterId)) return
  const next = new Set(expanded.value)
  next.add(masterId)
  expanded.value = next
}

function toggleExpand(masterId: number) {
  const next = new Set(expanded.value)
  if (next.has(masterId)) next.delete(masterId)
  else next.add(masterId)
  expanded.value = next
}

// ── Диалог создания/правки часов ──────────────────────────────────────────────
const hoursDialogOpen = ref(false)
const hoursEditing = ref<WorkHours | null>(null)
const hoursMaster = ref<{ id: number | null; name: string }>({ id: null, name: '' })

// «Добавить часы» из тулбара доступно только мастерам, у которых уже есть ставка.
const eligibleMasters = computed(() =>
  rows.value
    .filter((r) => r.hourlyRate != null)
    .map((r) => ({ id: r.masterId, name: r.masterName })),
)

// Выплатам ставка не нужна, поэтому диалог выплаты из тулбара предлагает все строки.
const allMasters = computed(() => rows.value.map((r) => ({ id: r.masterId, name: r.masterName })))

function openAddHours(row: SalaryRow) {
  hoursEditing.value = null
  hoursMaster.value = { id: row.masterId, name: row.masterName }
  hoursDialogOpen.value = true
}

function openAddHoursGeneral() {
  hoursEditing.value = null
  hoursMaster.value = { id: null, name: '' }
  hoursDialogOpen.value = true
}

async function onHoursSaved(masterId: number) {
  ensureExpanded(masterId)
  await Promise.all([invalidateSalaries(), invalidateSalaryEntries()])
}

// ── Диалог создания/правки выплаты ─────────────────────────────────────────────
const payoutDialogOpen = ref(false)
const payoutEditing = ref<Payout | null>(null)
const payoutMaster = ref<{ id: number | null; name: string }>({ id: null, name: '' })

function openAddPayout(row: SalaryRow) {
  payoutEditing.value = null
  payoutMaster.value = { id: row.masterId, name: row.masterName }
  payoutDialogOpen.value = true
}

function openAddPayoutGeneral() {
  payoutEditing.value = null
  payoutMaster.value = { id: null, name: '' }
  payoutDialogOpen.value = true
}

// При изменении выплаты меняются оба итога, поэтому инвалидируются оба ключа.
async function onPayoutSaved(masterId: number) {
  ensureExpanded(masterId)
  await Promise.all([invalidateSalaries(), invalidateSalaryEntries()])
}

// ── Правка из ленты подробностей ───────────────────────────────────────────────
// Лента — один список обоих видов; страница направляет каждую запись в ее диалог.
function openEditEntry(entry: SalaryEntry) {
  const master = rows.value.find((r) => r.masterId === entry.masterId)
  if (entry.kind === 'hours') {
    hoursEditing.value = entry
    hoursMaster.value = { id: entry.masterId, name: master?.masterName ?? '' }
    hoursDialogOpen.value = true
    return
  }
  payoutEditing.value = entry
  payoutMaster.value = { id: entry.masterId, name: master?.masterName ?? '' }
  payoutDialogOpen.value = true
}

// ── Удаление записи ────────────────────────────────────────────────────────────
const {
  open: deleteDialogOpen,
  target: deleteTarget,
  deleting,
  error: deleteError,
  ask: askDelete,
  onOpenChange: onDeleteDialogOpenChange,
  confirm: confirmDelete,
} = useDeleteConfirm<SalaryEntry>({
  remove: async (target) => {
    const isPayout = target.kind === 'payout'
    const result = isPayout ? await deletePayout(target.id) : await deleteWorkHours(target.id)
    if (result.ok || result.error === 'not_found') {
      toast.success(`${isPayout ? 'Выплата' : 'Запись'} ${result.ok ? 'удалена' : 'уже удалена'}`)
      return null
    }
    return result.error === 'unavailable'
      ? result.message
      : `Не удалось удалить ${entryNoun(target)}`
  },
  refresh: () => Promise.all([invalidateSalaries(), invalidateSalaryEntries()]),
  failure: (target) => `Не удалось удалить ${entryNoun(target)}`,
})

function entryNoun(entry: SalaryEntry): string {
  return entry.kind === 'payout' ? 'выплату' : 'запись'
}
</script>

<template>
  <div class="text-foreground p-2 sm:p-8 md:flex md:h-svh md:flex-col">
    <ProgressLine :active="progress" label="Обновление данных" />
    <div class="md:flex md:min-h-0 md:flex-1 md:flex-col">
      <header class="mb-6 shrink-0 flex flex-wrap items-start justify-between gap-4">
        <h1 class="text-2xl font-semibold">Зарплаты</h1>

        <!-- Подпись берется из `dataMonth`, а не `month`: пока на экране еще прошлый
             месяц, она говорит, к какому месяцу относится это число. -->
        <div
          v-if="!error"
          class="flex flex-col items-end gap-1 transition-opacity duration-200"
          :class="{ 'opacity-60': dimmed }"
        >
          <span class="text-xs text-muted-foreground">
            Всего к выплате<template v-if="dataMonth">
              за {{ formatMonthAccusative(dataMonth) }}</template
            >
          </span>
          <span
            class="text-2xl font-semibold tabular-nums"
            :class="{ 'text-destructive': monthTotal < 0 }"
          >
            <LoadingText :loading="showSkeleton" :handoff="handoff" skeleton-class="w-40">
              {{ formatAmount(monthTotal) }} ₽
            </LoadingText>
          </span>
        </div>
      </header>

      <div class="mb-4 shrink-0 flex flex-wrap items-end gap-3">
        <!-- На узком экране селектор занимает строку целиком, а кнопки делят
             следующую пополам: фиксированная w-44 оставляла полстроки пустой. -->
        <MonthSelect v-model="month" :options="monthOptions" />

        <div class="ml-auto flex w-full items-end gap-2 sm:w-auto">
          <Button
            v-if="showSkeleton || eligibleMasters.length > 0"
            variant="outline"
            size="sm"
            class="flex-1 sm:flex-none"
            :disabled="showSkeleton"
            @click="openAddHoursGeneral"
          >
            <ClockPlus class="size-4" /> Добавить часы
          </Button>
          <!-- Выплате ставка не нужна, поэтому этой кнопке достаточно, чтобы была строка. -->
          <Button
            v-if="showSkeleton || rows.length > 0"
            variant="outline"
            size="sm"
            class="flex-1 sm:flex-none"
            :disabled="showSkeleton"
            @click="openAddPayoutGeneral"
          >
            <Coins class="size-4" /> Добавить выплату
          </Button>
        </div>
      </div>

      <Alert v-if="error" variant="destructive" class="shrink-0">
        <AlertTitle>Не удалось загрузить зарплаты</AlertTitle>
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>

      <Table
        v-else-if="isWideScreen"
        container-class="rounded-md border border-border md:min-h-0 md:flex-1"
        :class="[{ 'table-fixed min-w-284': !isEmpty, 'h-full': isEmpty }]"
      >
        <colgroup v-if="!isEmpty">
          <col class="w-56" />
          <col class="w-40" />
          <col class="w-24" />
          <col class="w-36" />
          <col class="w-32" />
          <col class="w-36" />
          <col class="w-60" />
        </colgroup>
        <TableHeader class="sticky top-0 z-10 bg-muted">
          <TableRow>
            <TableHead class="px-4">Мастер</TableHead>
            <TableHead class="px-4 text-right whitespace-nowrap">Ставка ₽/ч</TableHead>
            <TableHead class="px-4 text-right">Часы</TableHead>
            <TableHead class="px-4 text-right whitespace-nowrap">За часы ₽</TableHead>
            <TableHead class="px-4 text-right whitespace-nowrap">Разовые ₽</TableHead>
            <TableHead class="px-4 text-right whitespace-nowrap">Итого ₽</TableHead>
            <TableHead class="px-4 text-right">Действия</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody
          class="transition-opacity duration-200"
          :class="{ handoff, 'opacity-60': dimmed }"
          :aria-busy="dimmed"
        >
          <template v-if="showSkeleton">
            <TableRow v-for="i in 6" :key="i" class="border-t-2 border-t-border" aria-hidden="true">
              <TableCell class="px-4"><SkeletonLine :class="boneWidth(i)" /></TableCell>
              <TableCell class="px-4">
                <div class="flex items-center justify-end gap-1">
                  <SkeletonLine class="w-10" />
                  <SkeletonIcons :count="1" />
                </div>
              </TableCell>
              <TableCell v-for="col in 4" :key="col" class="px-4">
                <SkeletonLine class="ml-auto w-14" />
              </TableCell>
              <TableCell class="px-4 text-right">
                <div class="inline-flex gap-1"><SkeletonIcons :count="3" /></div>
              </TableCell>
            </TableRow>
          </template>
          <TableEmpty v-else-if="isEmpty" :colspan="COLUMN_COUNT" class="whitespace-normal">
            <Empty class="gap-4 p-0">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Inbox />
                </EmptyMedia>
                <EmptyTitle>Некому начислять зарплату</EmptyTitle>
                <EmptyDescription>
                  Добавьте мастера на странице «Мастера» — и он появится здесь
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </TableEmpty>
          <template v-else>
            <template v-for="row in rows" :key="row.masterId">
              <TableRow class="border-t-2 border-t-border">
                <TableCell class="px-4 align-middle whitespace-normal font-medium">
                  {{ row.masterName }}
                </TableCell>
                <TableCell class="px-4 align-middle text-right tabular-nums">
                  <div class="inline-flex items-center justify-end gap-1">
                    <span :class="{ 'text-muted-foreground': row.hourlyRate == null }">
                      {{ row.hourlyRate != null ? formatAmount(row.hourlyRate) : 'не задана' }}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      :aria-label="`Изменить ставку — ${row.masterName}`"
                      @click="openRate(row)"
                    >
                      <Pencil class="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
                <TableCell class="px-4 align-middle text-right tabular-nums">
                  {{ formatHours(row.totalMinutes) }}
                </TableCell>
                <TableCell class="px-4 align-middle text-right tabular-nums">
                  {{ formatAmount(row.hoursSalary) }}
                </TableCell>
                <TableCell
                  class="px-4 align-middle text-right tabular-nums"
                  :class="{
                    'text-muted-foreground': row.payoutsTotal === 0,
                    'text-destructive': row.payoutsTotal < 0,
                  }"
                >
                  {{ row.payoutsTotal === 0 ? '—' : formatSigned(row.payoutsTotal) }}
                </TableCell>
                <TableCell
                  class="px-4 align-middle text-right font-medium tabular-nums"
                  :class="{ 'text-destructive': row.total < 0 }"
                >
                  {{ formatAmount(row.total) }}
                </TableCell>
                <TableCell class="px-4 align-middle text-right">
                  <div class="inline-flex gap-1">
                    <!-- Ставки еще нет: без нее часы не внести, поэтому строка
                         предлагает ее задать вместо мертвого отключенного «+».
                         Выплате ставка не нужна, так что ее кнопка есть всегда. -->
                    <Button
                      v-if="row.hourlyRate == null"
                      variant="outline"
                      size="sm"
                      class="h-7"
                      :aria-label="`Задать ставку — ${row.masterName}`"
                      @click="openRate(row)"
                    >
                      Задать ставку
                    </Button>
                    <Button
                      v-else
                      variant="ghost"
                      size="icon-sm"
                      title="Добавить часы"
                      :aria-label="`Добавить часы — ${row.masterName}`"
                      @click="openAddHours(row)"
                    >
                      <ClockPlus class="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title="Добавить выплату"
                      :aria-label="`Добавить выплату — ${row.masterName}`"
                      @click="openAddPayout(row)"
                    >
                      <Coins class="size-3.5" />
                    </Button>
                    <!-- Намеренно вне ветки со ставкой: у мастера без ставки все равно
                         могут быть выплаты, и строку нужно уметь сворачивать. -->
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      :title="
                        expanded.has(row.masterId)
                          ? 'Скрыть часы и выплаты'
                          : 'Показать часы и выплаты'
                      "
                      :aria-label="`${expanded.has(row.masterId) ? 'Скрыть' : 'Показать'} часы и выплаты — ${row.masterName}`"
                      @click="toggleExpand(row.masterId)"
                    >
                      <ChevronRight
                        class="size-4 transition-transform"
                        :class="{ 'rotate-90': expanded.has(row.masterId) }"
                      />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
              <MasterEntries
                v-if="expanded.has(row.masterId)"
                :master-id="row.masterId"
                :month="month"
                :column-count="COLUMN_COUNT"
                @edit="openEditEntry"
                @delete="askDelete"
              />
            </template>
          </template>
        </TableBody>
      </Table>

      <!-- Компактная раскладка: одна карточка на мастера. Имя и «Итого» —
           первая строка, остальные колонки уходят в подпись под именем, а
           колонка действий превращается в иконки справа от суммы. -->
      <div v-else class="overflow-hidden rounded-md border border-border">
        <template v-if="showSkeleton">
          <div
            v-for="i in 6"
            :key="i"
            class="flex items-start gap-3 border-b border-border px-3 py-3 last:border-b-0"
            aria-hidden="true"
          >
            <div class="min-w-0 flex-1">
              <SkeletonLine :class="boneWidth(i)" />
              <div class="mt-0.5 flex h-6 items-center"><SkeletonLine class="w-28 text-xs" /></div>
            </div>
            <div class="flex shrink-0 flex-col items-end gap-1">
              <SkeletonLine class="w-20" />
              <div class="inline-flex"><SkeletonIcons :count="3" /></div>
            </div>
          </div>
        </template>

        <Empty v-else-if="isEmpty" class="gap-4 p-6 md:p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Inbox />
            </EmptyMedia>
            <EmptyTitle>Некому начислять зарплату</EmptyTitle>
            <EmptyDescription>
              Добавьте мастера на странице «Мастера» — и он появится здесь
            </EmptyDescription>
          </EmptyHeader>
        </Empty>

        <div
          v-else
          class="transition-opacity duration-200"
          :class="{ handoff, 'opacity-60': dimmed }"
          :aria-busy="dimmed"
        >
          <div
            v-for="row in rows"
            :key="row.masterId"
            class="border-b border-border last:border-b-0"
          >
            <div class="flex items-start gap-3 px-3 py-3">
              <div class="min-w-0 flex-1">
                <div class="font-medium">{{ row.masterName }}</div>
                <div
                  class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground"
                >
                  <!-- Карандаш и есть кнопка «задать ставку»: отдельная текстовая
                       кнопка из таблицы в карточку уже не влезает. -->
                  <span class="inline-flex items-center gap-1">
                    Ставка
                    <span
                      class="tabular-nums"
                      :class="row.hourlyRate != null ? 'text-foreground' : ''"
                    >
                      {{
                        row.hourlyRate != null ? `${formatAmount(row.hourlyRate)} ₽/ч` : 'не задана'
                      }}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      class="size-6"
                      :aria-label="`Изменить ставку — ${row.masterName}`"
                      @click="openRate(row)"
                    >
                      <Pencil class="size-3.5" />
                    </Button>
                  </span>
                  <!-- Нули и прочерки в карточке — шум: показываем только то,
                       из чего действительно сложилось «Итого». -->
                  <span v-if="row.totalMinutes > 0" class="tabular-nums">
                    Часы <span class="text-foreground">{{ formatHours(row.totalMinutes) }}</span>
                  </span>
                  <span v-if="row.hoursSalary !== 0" class="tabular-nums">
                    За часы
                    <span class="text-foreground">{{ formatAmount(row.hoursSalary) }} ₽</span>
                  </span>
                  <span v-if="row.payoutsTotal !== 0" class="tabular-nums">
                    Разовые
                    <span :class="row.payoutsTotal < 0 ? 'text-destructive' : 'text-foreground'">
                      {{ formatSigned(row.payoutsTotal) }} ₽
                    </span>
                  </span>
                </div>
              </div>

              <div class="flex shrink-0 flex-col items-end gap-1">
                <span
                  class="font-semibold tabular-nums"
                  :class="{ 'text-destructive': row.total < 0 }"
                >
                  {{ formatAmount(row.total) }} ₽
                </span>
                <div class="inline-flex">
                  <Button
                    v-if="row.hourlyRate != null"
                    variant="ghost"
                    size="icon-sm"
                    :aria-label="`Добавить часы — ${row.masterName}`"
                    @click="openAddHours(row)"
                  >
                    <ClockPlus class="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    :aria-label="`Добавить выплату — ${row.masterName}`"
                    @click="openAddPayout(row)"
                  >
                    <Coins class="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    :aria-label="`${expanded.has(row.masterId) ? 'Скрыть' : 'Показать'} часы и выплаты — ${row.masterName}`"
                    @click="toggleExpand(row.masterId)"
                  >
                    <ChevronRight
                      class="size-4 transition-transform"
                      :class="{ 'rotate-90': expanded.has(row.masterId) }"
                    />
                  </Button>
                </div>
              </div>
            </div>

            <MasterEntries
              v-if="expanded.has(row.masterId)"
              layout="list"
              :master-id="row.masterId"
              :month="month"
              :column-count="COLUMN_COUNT"
              @edit="openEditEntry"
              @delete="askDelete"
            />
          </div>
        </div>
      </div>
    </div>

    <RateFormDialog
      v-model:open="rateDialogOpen"
      :master-id="rateTarget.masterId"
      :master-name="rateTarget.masterName"
      :current-rate="rateTarget.currentRate"
      @saved="onRateSaved"
    />

    <WorkHoursFormDialog
      v-model:open="hoursDialogOpen"
      :editing="hoursEditing"
      :master-id="hoursMaster.id"
      :master-name="hoursMaster.name"
      :masters="eligibleMasters"
      @saved="onHoursSaved"
    />

    <PayoutFormDialog
      v-model:open="payoutDialogOpen"
      :editing="payoutEditing"
      :master-id="payoutMaster.id"
      :master-name="payoutMaster.name"
      :masters="allMasters"
      @saved="onPayoutSaved"
    />

    <ConfirmDeleteDialog
      :open="deleteDialogOpen"
      :title="deleteTarget?.kind === 'payout' ? 'Удалить выплату?' : 'Удалить запись?'"
      :deleting="deleting"
      :error="deleteError"
      @update:open="onDeleteDialogOpenChange"
      @confirm="confirmDelete"
    >
      <template v-if="deleteTarget">
        {{ deleteTarget.kind === 'payout' ? 'Выплата' : 'Запись' }} за
        {{ formatDate(salaryEntryDate(deleteTarget)) }} будет удалена. Итоги пересчитаются. Действие
        нельзя отменить
      </template>
    </ConfirmDeleteDialog>
  </div>
</template>
