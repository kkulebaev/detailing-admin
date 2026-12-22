<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Ellipsis,
  Pencil,
  Plus,
  Trash2,
  Wrench,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useDeleteConfirm } from '@/composables/use-delete-confirm'
import {
  deleteMaster as apiDeleteMaster,
  reorderMasters as apiReorderMasters,
  type Master,
} from '@/lib/masters-api'
import {
  useInvalidateMasters,
  useInvalidateWorkRules,
  useMastersQuery,
  usePricelistQuery,
  useWorkRulesQuery,
} from '@/lib/queries'
import type { PricelistSection } from '@/lib/pricelist-api'
import type { WorkRule } from '@/lib/work-rules-api'
import { describeTarget, formatPay, sortByPricelist } from '@/lib/work-rules'
import { initials } from '@/lib/initials'
import { pluralize } from '@/lib/plural'
import MasterFormDialog from './MasterFormDialog.vue'
import MasterWorkRulesDialog from './MasterWorkRulesDialog.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import SkeletonLine from '@/components/SkeletonLine.vue'
import SkeletonIcons from '@/components/SkeletonIcons.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { useSkeleton } from '@/composables/use-skeleton'
import { boneWidth } from '@/lib/bone-width'

const { data: queryData, error: queryError, asyncStatus } = useMastersQuery()
const invalidateMasters = useInvalidateMasters()

// Локальная изменяемая копия серверного списка, отсортированная по position.
// Перестановка оптимистично меняет соседей местами здесь, чтобы UI обновлялся
// сразу; при ошибке `reorderMasters` инвалидация заново синхронизирует массив.
const rows = ref<Master[]>([])

watch(
  queryData,
  (r) => {
    if (r?.ok) {
      rows.value = r.masters.toSorted((a, b) => a.position - b.position || a.id - b.id)
    }
  },
  { immediate: true },
)

const { data: rulesData, asyncStatus: rulesStatus } = useWorkRulesQuery()

// Виды работ добавляют в строку вторую линию, поэтому ждем оба ответа: иначе список
// раздвигался бы уже после появления.
const loading = computed(
  () =>
    (asyncStatus.value === 'loading' && queryData.value === undefined) ||
    (rulesStatus.value === 'loading' && rulesData.value === undefined),
)
const { showSkeleton, handoff } = useSkeleton(loading)

const error = computed<string | null>(() => {
  if (queryError.value) return 'Сетевая ошибка при загрузке мастеров'
  const r = queryData.value
  if (!r || r.ok) return null
  if (r.error === 'unavailable') return r.message || 'База данных недоступна'
  return 'Не удалось загрузить список мастеров'
})

const dialogOpen = ref(false)
const editing = ref<Master | null>(null)

const invalidateWorkRules = useInvalidateWorkRules()
const { data: pricelistData } = usePricelistQuery()
const sections = computed<PricelistSection[]>(() =>
  pricelistData.value?.ok ? pricelistData.value.sections : [],
)

const rulesByMaster = computed(() => {
  const map = new Map<number, WorkRule[]>()
  const r = rulesData.value
  if (!r?.ok) return map
  for (const { masterId, ...rule } of r.rules) {
    const list = map.get(masterId) ?? []
    list.push(rule)
    map.set(masterId, list)
  }
  return map
})

const copySources = computed(() =>
  rows.value
    .filter((m) => m.id !== rulesTarget.value?.id && rulesOf(m).length > 0)
    .map((m) => ({ id: m.id, name: m.name, rules: rulesOf(m) })),
)

function rulesOf(master: Master): WorkRule[] {
  return rulesByMaster.value.get(master.id) ?? []
}

// Мастер может вести десяток правил: на узком экране полный список вытеснил бы строку с кнопками,
// поэтому показываем начало прайса, а остальное — в диалоге.
const SUMMARY_LIMIT = 3

function rulesSummary(master: Master): string {
  const parts = sortByPricelist(rulesOf(master), sections.value).map(
    (r) => `${describeTarget(r, sections.value).title} ${formatPay(r)}`,
  )
  const shown = parts.slice(0, SUMMARY_LIMIT).join(' · ')
  return parts.length > SUMMARY_LIMIT ? `${shown} · и еще ${parts.length - SUMMARY_LIMIT}` : shown
}

const rulesDialogOpen = ref(false)
const rulesTarget = ref<Master | null>(null)

function openRules(master: Master) {
  rulesTarget.value = master
  rulesDialogOpen.value = true
}

const reordering = ref(false)
const reorderMode = ref(false)

// Пока правила не загрузились, нельзя отличить «не настроены» от «еще не пришли» — без этого плашка мигала бы у всех.
const rulesLoaded = computed(() => rulesData.value?.ok === true)

// Цвет привязан к id, а не к позиции, чтобы аватар не перекрашивался при смене порядка.
const AVATAR_COLORS = [
  'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300',
] as const

function avatarColor(master: Master): string {
  return AVATAR_COLORS[master.id % AVATAR_COLORS.length]!
}

const countLabel = computed(
  () => `${rows.value.length} ${pluralize(rows.value.length, ['мастер', 'мастера', 'мастеров'])}`,
)

function openCreate() {
  editing.value = null
  dialogOpen.value = true
}

function openEdit(master: Master) {
  editing.value = master
  dialogOpen.value = true
}

async function move(index: number, dir: -1 | 1) {
  const target = index + dir
  if (target < 0 || target >= rows.value.length) return
  const next = [...rows.value]
  const tmp = next[index]!
  next[index] = next[target]!
  next[target] = tmp
  rows.value = next
  reordering.value = true
  try {
    const ids = next.map((m) => m.id)
    const result = await apiReorderMasters(ids)
    if (!result.ok) {
      const message =
        result.error === 'unavailable' ? result.message : 'Не удалось изменить порядок'
      toast.error(message)
      await invalidateMasters()
    }
  } catch {
    toast.error('Не удалось изменить порядок')
    await invalidateMasters()
  } finally {
    reordering.value = false
  }
}

const {
  open: deleteDialogOpen,
  target: deleteTarget,
  deleting,
  error: deleteError,
  ask: askDelete,
  onOpenChange: onDeleteDialogOpenChange,
  confirm: confirmDelete,
} = useDeleteConfirm<Master>({
  remove: async (target) => {
    const result = await apiDeleteMaster(target.id)
    if (result.ok) {
      toast.success('Мастер удален')
      return null
    }
    if (result.error === 'not_found') {
      // Уже удалено — пользователь этого и хотел; закрываем и обновляем.
      toast.error('Мастер уже удален')
      return null
    }
    // Настоящая ошибка — оставляем диалог открытым и показываем причину в нем.
    return result.error === 'unavailable' ? result.message : 'Не удалось удалить мастера'
  },
  refresh: invalidateMasters,
  failure: 'Не удалось удалить мастера',
})
</script>

<template>
  <div class="text-foreground p-2 sm:p-8">
    <div class="mx-auto max-w-3xl">
      <header class="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div class="grid gap-1">
          <h1 class="text-2xl font-semibold">Мастера</h1>
          <p v-if="!error" class="text-sm text-muted-foreground">
            <SkeletonLine v-if="showSkeleton" class="w-24" />
            <template v-else>
              {{
                reorderMode
                  ? 'Порядок, в котором мастера показываются в форме записи и графике'
                  : countLabel
              }}
            </template>
          </p>
        </div>
        <div class="flex items-center gap-2">
          <Button v-if="reorderMode" size="sm" @click="reorderMode = false">
            <Check class="size-4" /> Готово
          </Button>
          <template v-else>
            <Button
              v-if="rows.length > 1"
              variant="outline"
              size="sm"
              aria-label="Изменить порядок"
              @click="reorderMode = true"
            >
              <ArrowUpDown class="size-4" />
              <span class="hidden sm:inline">Порядок</span>
            </Button>
            <Button size="sm" @click="openCreate"> <Plus class="size-4" /> Добавить </Button>
          </template>
        </div>
      </header>

      <Alert v-if="error" variant="destructive">
        <AlertTitle>Не удалось загрузить мастеров</AlertTitle>
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>

      <div v-else class="overflow-hidden rounded-lg border border-border">
        <template v-if="showSkeleton">
          <div
            v-for="i in 5"
            :key="i"
            class="flex items-center gap-3 border-b border-border px-4 py-3.5 last:border-b-0"
            aria-hidden="true"
          >
            <Skeleton class="size-10 rounded-full" />
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <SkeletonLine class="w-40" />
              <SkeletonLine class="text-xs" :class="boneWidth(i)" />
            </div>
            <SkeletonIcons :count="1" />
          </div>
        </template>

        <p
          v-else-if="rows.length === 0"
          class="px-4 py-8 text-center text-sm text-muted-foreground"
        >
          Список мастеров пуст
        </p>

        <div v-else :class="{ handoff }">
          <div
            v-for="(master, idx) in rows"
            :key="master.id"
            class="relative flex items-center gap-3 border-b border-border px-4 last:border-b-0"
            :class="reorderMode ? 'py-2.5' : 'py-3.5 transition-colors hover:bg-muted/50'"
          >
            <span
              v-if="reorderMode"
              class="w-5 text-right text-sm text-muted-foreground tabular-nums"
            >
              {{ idx + 1 }}
            </span>

            <Avatar class="size-10">
              <AvatarFallback :class="['text-sm font-semibold', avatarColor(master)]">
                {{ initials(master.name) }}
              </AvatarFallback>
            </Avatar>

            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span v-if="reorderMode" class="truncate font-medium">{{ master.name }}</span>
              <!-- Растянутая на всю строку кнопка: клик по строке открывает редактирование и доступен с клавиатуры. -->
              <button
                v-else
                type="button"
                class="truncate text-left font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                @click="openEdit(master)"
              >
                {{ master.name }}
              </button>
              <template v-if="!reorderMode">
                <span
                  v-if="rulesOf(master).length > 0"
                  class="text-xs break-words text-muted-foreground"
                  data-testid="work-rules-summary"
                >
                  {{ rulesSummary(master) }}
                </span>
                <button
                  v-else-if="rulesLoaded"
                  type="button"
                  class="relative mt-0.5 inline-flex w-fit items-center gap-1 rounded-md border border-dashed border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400 dark:hover:bg-amber-950"
                  @click="openRules(master)"
                >
                  <CircleAlert class="size-3.5" /> Виды работ не настроены
                </button>
              </template>
            </div>

            <div v-if="reorderMode" class="inline-flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                :disabled="idx === 0 || reordering"
                :aria-label="`Поднять ${master.name}`"
                @click="move(idx, -1)"
              >
                <ChevronUp class="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                :disabled="idx === rows.length - 1 || reordering"
                :aria-label="`Опустить ${master.name}`"
                @click="move(idx, 1)"
              >
                <ChevronDown class="size-4" />
              </Button>
            </div>

            <DropdownMenu v-else>
              <DropdownMenuTrigger as-child>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="relative"
                  :aria-label="`Действия ${master.name}`"
                >
                  <Ellipsis class="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" class="w-56">
                <DropdownMenuItem @select="openEdit(master)">
                  <Pencil /> Редактировать
                </DropdownMenuItem>
                <DropdownMenuItem @select="openRules(master)">
                  <Wrench /> Виды работ и оплата
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" @select="askDelete(master)">
                  <Trash2 /> Удалить
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </div>

    <MasterFormDialog v-model:open="dialogOpen" :editing="editing" @saved="invalidateMasters" />

    <MasterWorkRulesDialog
      v-model:open="rulesDialogOpen"
      :master="rulesTarget"
      :rules="rulesTarget ? rulesOf(rulesTarget) : []"
      :sections="sections"
      :copy-sources="copySources"
      @saved="invalidateWorkRules"
    />

    <ConfirmDeleteDialog
      :open="deleteDialogOpen"
      title="Удалить мастера?"
      :deleting="deleting"
      :error="deleteError"
      @update:open="onDeleteDialogOpenChange"
      @confirm="confirmDelete"
    >
      <template v-if="deleteTarget">
        Мастер «{{ deleteTarget.name }}» пропадет из списков, а его записи и зарплата сохранятся.
        Вернуть мастера можно только через базу данных
      </template>
    </ConfirmDeleteDialog>
  </div>
</template>
