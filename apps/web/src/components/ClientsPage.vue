<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createReusableTemplate, useClipboard, useMediaQuery, useTimeoutFn } from '@vueuse/core'
import {
  ChevronDown,
  ChevronsUpDown,
  ChevronUp,
  Download,
  Inbox,
  Pencil,
  Plus,
  SearchX,
  Trash2,
  X,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import {
  clientsExportUrl,
  deleteClient as apiDeleteClient,
  type Car,
  type Client,
  type GetApiClientsParams,
} from '@/lib/clients-api'
import { downloadFile, exportFilename } from '@/lib/download'
import { formatPhone } from '@/lib/phone'
import { useClientsQuery, useInvalidateClients, usePrefetchClientDetail } from '@/lib/queries'
import { useOffsetPagination } from '@/composables/use-offset-pagination'
import { useDeleteConfirm } from '@/composables/use-delete-confirm'
import { useDebouncedSearch } from '@/composables/use-debounced-search'
import { usePending } from '@/composables/use-pending'
import { useSkeleton } from '@/composables/use-skeleton'
import {
  enumParam,
  pageParam,
  textParam,
  useQueryParam,
  watchFilters,
} from '@/composables/use-query-param'
import IconSwap from '@/components/IconSwap.vue'
import ProgressLine from '@/components/ProgressLine.vue'
import ClientFormDialog from './ClientFormDialog.vue'
import ClientDetailDialog from './ClientDetailDialog.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import SearchInput from '@/components/SearchInput.vue'
import PendingLabel from '@/components/PendingLabel.vue'
import { Button } from '@/components/ui/button'
import TablePagination from './TablePagination.vue'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import SkeletonLine from '@/components/SkeletonLine.vue'
import SkeletonIcons from '@/components/SkeletonIcons.vue'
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

const COLUMN_COUNT = 6

// Шесть колонок таблицы не помещаются в телефон, поэтому ниже 640px клиент
// показывается карточкой. Данные, фильтры и диалоги у раскладок общие.
const isWideScreen = useMediaQuery('(min-width: 640px)')

// Таблица и карточки показывают одно и то же пустое состояние и кнопки строки.
const [DefineEmptyBody, ReuseEmptyBody] = createReusableTemplate()
const [DefineRowActions, ReuseRowActions] = createReusableTemplate<{ row: Client }>({
  // Иначе Vue считает row атрибутом, а у шаблона нет одного корня.
  props: { row: { type: Object, required: true } },
})

// ── Состояние фильтров / сортировки / пагинации ─────────────────────────────
const {
  input: searchInput,
  debounced: searchDebounced,
  applied: search,
  setNow: setSearchNow,
} = useDebouncedSearch()

type SortColumn = 'name' | 'phone' | 'createdAt'
const sort = ref<SortColumn>('name')
const dir = ref<'asc' | 'desc'>('asc')

// Один список на две раскладки: шапка таблицы на десктопе и полоска чипов над
// карточками на телефоне — иначе подписи колонок пришлось бы держать в двух
// местах синхронно.
const SORT_COLUMNS: readonly { key: SortColumn; label: string }[] = [
  { key: 'name', label: 'Имя' },
  { key: 'phone', label: 'Телефон' },
  { key: 'createdAt', label: 'Добавлен' },
]

const { limit: LIMIT, offset, page, resetToFirstPage, keepWithin } = useOffsetPagination()

// Карточка клиента — тот же экземпляр страницы на /clients/:id, поэтому параметры
// списка принадлежат обоим маршрутам и переносятся в адрес карточки.
const LIST_ROUTES = ['clients', 'client-detail']
useQueryParam('q', search, { ...textParam(), routes: LIST_ROUTES })
useQueryParam('sort', sort, {
  ...enumParam(['name', 'phone', 'createdAt'], 'name'),
  routes: LIST_ROUTES,
})
useQueryParam('dir', dir, { ...enumParam(['asc', 'desc'], 'asc'), routes: LIST_ROUTES })
useQueryParam('page', page, { ...pageParam(), routes: LIST_ROUTES })

const params = computed<GetApiClientsParams>(() => ({
  limit: LIMIT,
  offset: offset.value,
  q: searchDebounced.value.trim() || undefined,
  sort: sort.value,
  dir: dir.value,
}))

// Любое изменение фильтра/сортировки возвращает на первую страницу; пагинация сама
// двигает `offset` напрямую и намеренно сюда не входит.
watchFilters([searchDebounced, sort, dir], () => {
  resetToFirstPage()
})

const {
  data: queryData,
  error: queryError,
  asyncStatus,
  isPlaceholderData,
} = useClientsQuery(params)
const invalidateClients = useInvalidateClients()

// ── Карточка клиента (Sheet, управляемый маршрутом) ─────────────────────────
// `/clients` и `/clients/:id` рендерят один и тот же компонент, поэтому список остается
// смонтированным (фильтры/страница сохраняются), пока поверх выезжает Sheet. `detailId`
// повторяет параметр маршрута, чтобы прямая ссылка на /clients/:id открывала Sheet.
const route = useRoute()
const router = useRouter()
const detailId = ref<string | null>(null)
const detailOpen = computed(() => detailId.value != null)
watch(
  () => route.params.id,
  (id) => {
    detailId.value = typeof id === 'string' ? id : null
  },
  { immediate: true },
)

function openDetail(id: string) {
  router.push({ name: 'client-detail', params: { id }, query: route.query })
}

// Задержка отсекает курсор, который просто проезжает по списку, и начало прокрутки
// пальцем: без нее каждая задетая строка стоила бы запроса.
const HOVER_INTENT_MS = 80
const { start: startPrefetch, stop: stopPrefetch } = useTimeoutFn(
  usePrefetchClientDetail(),
  HOVER_INTENT_MS,
  { immediate: false },
)

const data = computed<Client[]>(() => {
  const r = queryData.value
  return r?.ok ? r.clients : []
})

const total = computed(() => {
  const r = queryData.value
  return r?.ok ? r.total : 0
})
keepWithin(total)

const detailPreview = computed(() => data.value.find((c) => c.id === detailId.value) ?? null)

// Скелетон только при самой первой загрузке — фоновые перезапросы оставляют видимыми
// прежние строки (placeholderData в useClientsQuery), поэтому `loading` тогда false.
const loading = computed(() => asyncStatus.value === 'loading' && queryData.value === undefined)

const { showSkeleton, handoff } = useSkeleton(loading)

// Другой период или фильтр: на экране еще прошлые данные.
const { progress, dimmed } = usePending(isPlaceholderData)

const error = computed<string | null>(() => {
  if (queryError.value) return 'Сетевая ошибка при загрузке клиентов'
  const r = queryData.value
  if (!r || r.ok) return null
  if (r.error === 'unavailable') return r.message || 'База данных недоступна'
  return 'Не удалось загрузить список клиентов'
})

// ── Сортировка ──────────────────────────────────────────────────────────────
function sortState(col: SortColumn): 'asc' | 'desc' | false {
  return sort.value === col ? dir.value : false
}

// Первый клик по колонке сортирует по возрастанию; клик по активной колонке меняет
// направление. Состояния «без сортировки» нет — список всегда упорядочен.
function toggleSort(col: SortColumn) {
  if (sort.value === col) {
    dir.value = dir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sort.value = col
    dir.value = 'asc'
  }
}

function ariaSortFor(state: false | 'asc' | 'desc'): 'ascending' | 'descending' | 'none' {
  if (state === 'asc') return 'ascending'
  if (state === 'desc') return 'descending'
  return 'none'
}

// ── Пустое состояние / сброс ────────────────────────────────────────────────
const isEmpty = computed(
  () =>
    asyncStatus.value !== 'loading' &&
    !showSkeleton.value &&
    !loading.value &&
    data.value.length === 0,
)

const hasActiveFilters = computed(() => searchInput.value.trim() !== '')

function resetFilters() {
  // Сбрасываем debounce, чтобы запрос убрал поисковую строку в этом же тике, а не
  // через 300 мс, — так пустое состояние не мелькает при сбросе.
  setSearchNow('')
}

// ── Экспорт CSV ─────────────────────────────────────────────────────────────
const exporting = ref(false)

async function onExport() {
  if (exporting.value || total.value === 0) return
  exporting.value = true
  try {
    await downloadFile(clientsExportUrl(params.value), exportFilename('clients'))
  } catch {
    toast.error('Не удалось выгрузить CSV')
  } finally {
    exporting.value = false
  }
}

// ── Действия со строкой / диалоги ───────────────────────────────────────────
const dialogOpen = ref(false)
const editing = ref<Client | null>(null)

const { copy, isSupported: clipboardSupported } = useClipboard({ legacy: true })

function formatCreatedAt(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}.${mm}.${d.getFullYear()}`
}

function formatCar(car: Car): string {
  return car.plate ? `${car.makeModel} (${car.plate})` : car.makeModel
}

async function copyPhone(phone: string) {
  const formatted = formatPhone(phone)
  if (!clipboardSupported.value) {
    toast.error('Копирование недоступно в этом браузере')
    return
  }
  try {
    await copy(formatted)
    toast.success('Телефон скопирован', { description: formatted })
  } catch {
    toast.error('Не удалось скопировать телефон')
  }
}

function openCreate() {
  editing.value = null
  dialogOpen.value = true
}

function openEdit(client: Client) {
  editing.value = client
  dialogOpen.value = true
}

const {
  open: deleteDialogOpen,
  target: deleteTarget,
  deleting,
  error: deleteError,
  ask: askDelete,
  onOpenChange: onDeleteDialogOpenChange,
  confirm: confirmDelete,
} = useDeleteConfirm<Client>({
  remove: async (target) => {
    const result = await apiDeleteClient(target.id)
    if (result.ok) {
      toast.success('Клиент удален')
      return null
    }
    if (result.error === 'not_found') {
      // Клиента уже нет — пользователь этого и хотел; закрываем и обновляем.
      toast.error('Клиент уже удален')
      return null
    }
    // Настоящая ошибка — оставляем диалог открытым и показываем причину в нем.
    if (result.error === 'conflict') {
      return 'У клиента есть записи. Сначала удалите или перенесите его записи, затем удалите клиента'
    }
    return result.error === 'unavailable' ? result.message : 'Не удалось удалить клиента'
  },
  refresh: invalidateClients,
  failure: 'Не удалось удалить клиента',
})
</script>

<template>
  <!-- Мобильный: обычный поток страницы (строк влезает мало — пусть прокручивается вся страница).
       md+: flex-колонка фиксированной высоты, чтобы прокручивались только строки внутри. -->
  <div class="text-foreground p-2 sm:p-8 md:flex md:h-svh md:flex-col">
    <ProgressLine :active="progress" label="Обновление данных" />
    <DefineEmptyBody>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <component :is="hasActiveFilters ? SearchX : Inbox" />
        </EmptyMedia>
        <EmptyTitle>
          {{ hasActiveFilters ? 'Ничего не найдено' : 'Пока нет клиентов' }}
        </EmptyTitle>
        <EmptyDescription>
          {{
            hasActiveFilters
              ? 'Попробуйте изменить условия или сбросить фильтры'
              : 'Клиенты появятся здесь после первой записи'
          }}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent v-if="hasActiveFilters">
        <Button variant="outline" size="sm" class="gap-1" @click="resetFilters">
          <X class="size-4" /> Сбросить фильтры
        </Button>
      </EmptyContent>
    </DefineEmptyBody>

    <DefineRowActions v-slot="{ row }">
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="`Редактировать клиента ${row.name || row.phone}`"
        @click.stop="openEdit(row)"
      >
        <Pencil class="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="`Удалить клиента ${row.name || row.phone}`"
        @click.stop="askDelete(row)"
      >
        <Trash2 class="size-3.5" />
      </Button>
    </DefineRowActions>

    <div class="md:flex md:min-h-0 md:flex-1 md:flex-col">
      <header class="mb-6 shrink-0">
        <h1 class="text-2xl font-semibold">Клиенты</h1>
      </header>

      <!-- Фильтры -->
      <div class="mb-4 shrink-0 flex flex-wrap items-end gap-3">
        <div class="flex flex-1 flex-col gap-1">
          <span class="text-xs text-muted-foreground">Поиск</span>
          <SearchInput v-model="searchInput" placeholder="Машина, имя или телефон" />
        </div>

        <!-- Кнопки сброса в панели нет намеренно (в отличие от «Записей», где
             фильтров несколько): поиск здесь единственный фильтр, и крестик
             внутри поля уже его очищает.

             Выгрузка CSV на телефоне бесполезна и занимает место в панели, так
             что кнопка живет только на широком экране — как на «Записях». -->
        <Button
          v-if="isWideScreen"
          variant="outline"
          size="sm"
          class="gap-1"
          :disabled="exporting || loading || total === 0"
          @click="onExport"
        >
          <PendingLabel :pending="exporting">
            <Download class="size-4" /> Экспорт
            <template #pending><Download class="size-4" /> Экспорт…</template>
          </PendingLabel>
        </Button>

        <!-- Единственная кнопка, которая остается на узком экране, поэтому она
             умещается в строку с поиском: поле растягивается на остаток. -->
        <Button variant="outline" size="sm" @click="openCreate">
          <Plus class="size-4" /> Клиент
        </Button>
      </div>

      <Alert v-if="error" variant="destructive" class="shrink-0">
        <AlertTitle>Не удалось загрузить клиентов</AlertTitle>
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>

      <Table
        v-else-if="isWideScreen"
        container-class="rounded-md border border-border md:min-h-0 md:flex-1"
        :class="[{ 'table-fixed min-w-228': !isEmpty, 'h-full': isEmpty }]"
      >
        <colgroup v-if="!isEmpty">
          <col class="w-16" />
          <col />
          <col class="w-56" />
          <col class="w-36" />
          <col class="w-52" />
          <col class="w-28" />
        </colgroup>
        <TableHeader v-if="!isEmpty" class="sticky top-0 z-10 bg-muted">
          <TableRow>
            <TableHead class="px-4">#</TableHead>
            <TableHead
              v-for="col in SORT_COLUMNS"
              :key="col.key"
              class="px-4"
              :aria-sort="ariaSortFor(sortState(col.key))"
            >
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :class="{ 'text-foreground': sortState(col.key) }"
                @click="toggleSort(col.key)"
              >
                {{ col.label }}
                <IconSwap>
                  <ChevronUp v-if="sortState(col.key) === 'asc'" class="size-3.5" />
                  <ChevronDown v-else-if="sortState(col.key) === 'desc'" class="size-3.5" />
                  <ChevronsUpDown v-else class="size-3.5 opacity-50" />
                </IconSwap>
              </button>
            </TableHead>
            <TableHead class="px-4">Машины</TableHead>
            <TableHead class="px-4 text-right">Действия</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody
          class="transition-opacity duration-200"
          :class="{ handoff, 'opacity-60': dimmed }"
          :aria-busy="dimmed"
        >
          <template v-if="showSkeleton">
            <TableRow v-for="i in 10" :key="i" aria-hidden="true">
              <TableCell class="px-4"><SkeletonLine class="w-5" /></TableCell>
              <TableCell class="px-4"><SkeletonLine :class="boneWidth(i)" /></TableCell>
              <TableCell class="px-4"><SkeletonLine class="w-36" /></TableCell>
              <TableCell class="px-4"><SkeletonLine class="w-20" /></TableCell>
              <TableCell class="px-4"><SkeletonLine :class="boneWidth(i + 2)" /></TableCell>
              <TableCell class="px-4 text-right">
                <div class="inline-flex gap-1"><SkeletonIcons :count="2" /></div>
              </TableCell>
            </TableRow>
          </template>
          <TableEmpty v-else-if="isEmpty" :colspan="COLUMN_COUNT" class="whitespace-normal">
            <Empty class="gap-4 p-0">
              <ReuseEmptyBody />
            </Empty>
          </TableEmpty>
          <template v-else>
            <TableRow
              v-for="(row, idx) in data"
              :key="row.id"
              class="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              tabindex="0"
              role="button"
              :aria-label="`Открыть карточку клиента ${row.name || formatPhone(row.phone)}`"
              @click="openDetail(row.id)"
              @pointerenter="startPrefetch(row.id)"
              @pointerleave="stopPrefetch"
              @keydown.enter.self.prevent="openDetail(row.id)"
              @keydown.space.self.prevent="openDetail(row.id)"
            >
              <TableCell class="px-4 text-muted-foreground tabular-nums">
                {{ offset + idx + 1 }}
              </TableCell>
              <TableCell class="px-4">{{ row.name || '—' }}</TableCell>
              <TableCell class="px-4 tabular-nums">
                <button
                  type="button"
                  class="rounded px-1 py-0.5 text-left whitespace-nowrap hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  :title="`Скопировать ${formatPhone(row.phone)}`"
                  @click.stop="copyPhone(row.phone)"
                >
                  {{ formatPhone(row.phone) }}
                </button>
              </TableCell>
              <TableCell class="px-4 tabular-nums text-muted-foreground">
                {{ formatCreatedAt(row.createdAt) }}
              </TableCell>
              <TableCell class="px-4">
                <span v-if="row.cars.length === 0" class="text-muted-foreground">—</span>
                <span v-else-if="row.cars.length === 1" class="truncate block">
                  {{ formatCar(row.cars[0]!) }}
                </span>
                <Popover v-else>
                  <PopoverTrigger as-child>
                    <button
                      type="button"
                      class="inline-flex max-w-full items-center gap-1 rounded px-1 py-0.5 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      @click.stop
                    >
                      <span class="truncate">{{ formatCar(row.cars[0]!) }}</span>
                      <span class="shrink-0 text-muted-foreground">+{{ row.cars.length - 1 }}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent class="w-64 p-2" align="start">
                    <ul class="space-y-1 text-sm">
                      <li v-for="car in row.cars" :key="car.id">{{ formatCar(car) }}</li>
                    </ul>
                  </PopoverContent>
                </Popover>
              </TableCell>
              <TableCell class="px-4 text-right">
                <div class="inline-flex gap-1">
                  <ReuseRowActions :row="row" />
                </div>
              </TableCell>
            </TableRow>
          </template>
        </TableBody>
      </Table>

      <!-- Компактная раскладка: клиент — карточка, шапка таблицы сжимается в
           полоску чипов сортировки над списком. -->
      <div v-else class="overflow-hidden rounded-md border border-border">
        <div
          v-if="!isEmpty"
          class="flex items-center gap-1 border-b border-border bg-muted px-2 py-1.5 text-xs text-muted-foreground"
        >
          <button
            v-for="col in SORT_COLUMNS"
            :key="col.key"
            type="button"
            class="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="{ 'text-foreground': sortState(col.key) }"
            :aria-label="`Сортировать по «${col.label}»`"
            @click="toggleSort(col.key)"
          >
            {{ col.label }}
            <IconSwap>
              <ChevronUp v-if="sortState(col.key) === 'asc'" class="size-3.5" />
              <ChevronDown v-else-if="sortState(col.key) === 'desc'" class="size-3.5" />
              <ChevronsUpDown v-else class="size-3.5 opacity-50" />
            </IconSwap>
          </button>
        </div>

        <template v-if="showSkeleton">
          <div
            v-for="i in 8"
            :key="i"
            class="flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0"
            aria-hidden="true"
          >
            <div class="min-w-0 flex-1">
              <div class="flex items-center justify-between gap-2">
                <div class="flex-1"><SkeletonLine :class="boneWidth(i)" /></div>
                <SkeletonLine class="w-16 text-xs" />
              </div>
              <SkeletonLine class="w-36 text-sm" />
              <SkeletonLine class="text-xs" :class="boneWidth(i + 2)" />
            </div>
            <div class="inline-flex shrink-0"><SkeletonIcons :count="2" /></div>
          </div>
        </template>

        <Empty v-else-if="isEmpty" class="gap-4 p-6 md:p-6">
          <ReuseEmptyBody />
        </Empty>

        <!-- Вся карточка — одна тап-зона: на тач вложенные цели (копирование
             телефона, поповер машин) срабатывают вместо открытия карточки,
             поэтому копирование живет в самой карточке клиента, а список машин
             просто перечислен и обрезан по ширине. Кнопки правки и удаления
             остаются: в карточке клиента их нет. -->
        <div
          v-else
          class="transition-opacity duration-200"
          :class="{ handoff, 'opacity-60': dimmed }"
          :aria-busy="dimmed"
        >
          <div
            v-for="row in data"
            :key="row.id"
            class="flex cursor-pointer items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            tabindex="0"
            role="button"
            :aria-label="`Открыть карточку клиента ${row.name || formatPhone(row.phone)}`"
            @click="openDetail(row.id)"
            @pointerenter="startPrefetch(row.id)"
            @pointerleave="stopPrefetch"
            @keydown.enter.self.prevent="openDetail(row.id)"
            @keydown.space.self.prevent="openDetail(row.id)"
          >
            <!-- Заголовок — имя, а у безымянного клиента телефон: строка «—» на
               месте имени выглядела как пустая карточка. Поэтому телефон
               повторяется ниже только тогда, когда имя есть. -->
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline gap-2">
                <span class="truncate font-medium" :class="{ 'tabular-nums': !row.name }">
                  {{ row.name || formatPhone(row.phone) }}
                </span>
                <span class="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                  {{ formatCreatedAt(row.createdAt) }}
                </span>
              </div>
              <div v-if="row.name" class="text-sm tabular-nums text-muted-foreground">
                {{ formatPhone(row.phone) }}
              </div>
              <div v-if="row.cars.length > 0" class="truncate text-xs text-muted-foreground">
                {{ row.cars.map(formatCar).join(', ') }}
              </div>
            </div>
            <div class="inline-flex shrink-0">
              <ReuseRowActions :row="row" />
            </div>
          </div>
        </div>
      </div>

      <TablePagination
        v-if="!error"
        v-model:page="page"
        :total="total"
        :items-per-page="LIMIT"
        :loading="showSkeleton"
      />
    </div>

    <ClientFormDialog v-model:open="dialogOpen" :client="editing" @saved="invalidateClients" />

    <ClientDetailDialog :open="detailOpen" :client-id="detailId" :preview="detailPreview" />

    <ConfirmDeleteDialog
      :open="deleteDialogOpen"
      title="Удалить клиента?"
      :deleting="deleting"
      :error="deleteError"
      @update:open="onDeleteDialogOpenChange"
      @confirm="confirmDelete"
    >
      <template v-if="deleteTarget">
        Клиент «{{ deleteTarget.name || formatPhone(deleteTarget.phone) }}» будет удален. Действие
        нельзя отменить
      </template>
    </ConfirmDeleteDialog>
  </div>
</template>
