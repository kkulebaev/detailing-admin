<script setup lang="ts">
import { computed } from 'vue'
import { Inbox, Pencil, Trash2 } from '@lucide/vue'
import { salaryEntryDate, type SalaryEntry } from '@detailing-admin/shared'
import { useSalaryEntriesQuery } from '@/lib/queries'
import { formatAmount, formatSigned } from '@/lib/money'
import { formatIsoDate } from '@/lib/date'
import { formatEntryAmount, formatHours } from '@/lib/salary-format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { TableCell, TableRow } from '@/components/ui/table'

// `layout` выбирает разметку под родителя: `table` — подстроки таблицы на
// десктопе, `list` — блоки внутри карточки мастера на узком экране. Запрос и
// форматтеры общие, поэтому две раскладки живут в одном компоненте.
const props = withDefaults(
  defineProps<{
    masterId: number
    month: string
    columnCount: number
    layout?: 'table' | 'list'
  }>(),
  { layout: 'table' },
)
const emit = defineEmits<{ edit: [SalaryEntry]; delete: [SalaryEntry] }>()

// Свой запрос на каждого раскрытого мастера → открытыми могут быть сразу
// несколько, у каждого своя запись в кэше. useInvalidateSalaryEntries (по
// префиксу ключа) обновляет все. Часы и выплаты приходят одной отсортированной
// лентой, поэтому состояние загрузки/ошибки здесь одно, а не сочетание двух.
const {
  data,
  error: queryError,
  asyncStatus,
} = useSalaryEntriesQuery(
  computed<number | null>(() => props.masterId),
  computed(() => props.month),
)

const entries = computed<SalaryEntry[]>(() => {
  const r = data.value
  return r?.ok ? r.entries : []
})

const loading = computed(() => asyncStatus.value === 'loading' && data.value === undefined)

const error = computed<string | null>(() => {
  if (queryError.value) return 'Сетевая ошибка при загрузке записей'
  const r = data.value
  if (!r || r.ok) return null
  if (r.error === 'unavailable') return r.message || 'База данных недоступна'
  return 'Не удалось загрузить записи'
})

// "2026-01-22" → "22 января 2026 г."
function formatDate(iso: string): string {
  return formatIsoDate(iso, { day: 'numeric', month: 'long', year: 'numeric' })
}

// Месяц и год выбраны селектором наверху, поэтому в карточке от даты нужен
// только день: «11 сент.» оставляет место сумме и кнопкам в одной строке.
function formatDateShort(iso: string): string {
  return formatIsoDate(iso, { day: 'numeric', month: 'short' })
}
</script>

<template>
  <!-- ── Список: карточка мастера на узком экране ─────────────────────────── -->
  <template v-if="layout === 'list'">
    <div v-if="loading" class="bg-muted py-2 pr-3 pl-4">
      <div class="border-l-2 border-muted-foreground/30 pl-3">
        <Skeleton class="h-4 w-full" />
      </div>
    </div>

    <div v-else-if="error" class="bg-muted py-2 pr-3 pl-4 text-sm text-destructive">
      <div class="border-l-2 border-muted-foreground/30 pl-3">{{ error }}</div>
    </div>

    <div
      v-else-if="entries.length === 0"
      class="bg-muted py-3 pr-3 pl-4 text-sm text-muted-foreground"
    >
      <div class="border-l-2 border-muted-foreground/30 pl-3">
        <span class="inline-flex items-center gap-2">
          <Inbox class="size-3.5" /> Нет часов и выплат за месяц
        </span>
      </div>
    </div>

    <template v-else>
      <div
        v-for="entry in entries"
        :key="`${entry.kind}-${entry.id}`"
        class="flex items-start gap-2 bg-muted py-2 pr-2 pl-4"
      >
        <div class="min-w-0 flex-1 border-l-2 border-muted-foreground/30 pl-3">
          <div class="text-sm tabular-nums">{{ formatDateShort(salaryEntryDate(entry)) }}</div>
          <div class="text-xs text-muted-foreground tabular-nums">
            <template v-if="entry.kind === 'hours'">
              {{ formatHours(entry.minutes) }} ч × {{ formatAmount(entry.rateSnapshot) }} ₽
            </template>
            <template v-else>разовая</template>
          </div>
          <div v-if="entry.note" class="text-xs text-muted-foreground">{{ entry.note }}</div>
        </div>

        <span
          class="shrink-0 pt-0.5 text-sm tabular-nums"
          :class="{ 'text-destructive': entry.kind === 'payout' && entry.amount < 0 }"
        >
          {{
            entry.kind === 'hours'
              ? formatEntryAmount(entry.minutes, entry.rateSnapshot)
              : formatSigned(entry.amount)
          }}
          ₽
        </span>

        <div class="inline-flex shrink-0">
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="`${
              entry.kind === 'hours' ? 'Редактировать запись' : 'Редактировать выплату'
            } за ${formatDate(salaryEntryDate(entry))}`"
            @click="emit('edit', entry)"
          >
            <Pencil class="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            :aria-label="`${
              entry.kind === 'hours' ? 'Удалить запись' : 'Удалить выплату'
            } за ${formatDate(salaryEntryDate(entry))}`"
            @click="emit('delete', entry)"
          >
            <Trash2 class="size-3.5" />
          </Button>
        </div>
      </div>
    </template>
  </template>

  <!-- ── Таблица: подстроки под строкой мастера ───────────────────────────── -->
  <template v-else>
    <TableRow v-if="loading" class="bg-muted hover:bg-muted">
      <TableCell :colspan="columnCount" class="py-2 pr-4 pl-6">
        <div class="border-l-2 border-muted-foreground/30 pl-4">
          <Skeleton class="h-4 w-full" />
        </div>
      </TableCell>
    </TableRow>

    <TableRow v-else-if="error" class="bg-muted hover:bg-muted">
      <TableCell :colspan="columnCount" class="py-2 pr-4 pl-6 text-sm text-destructive">
        <div class="border-l-2 border-muted-foreground/30 pl-4">{{ error }}</div>
      </TableCell>
    </TableRow>

    <!-- Автораскрытие открывает только строки с данными, но шеврон открывает любую:
         без этой строки ручное раскрытие переключило бы кнопку и не показало
         ничего. -->
    <TableRow v-else-if="entries.length === 0" class="bg-muted hover:bg-muted">
      <TableCell :colspan="columnCount" class="py-3 pr-4 pl-6 text-sm text-muted-foreground">
        <div class="border-l-2 border-muted-foreground/30 pl-4">
          <span class="inline-flex items-center gap-2">
            <Inbox class="size-3.5" /> Нет часов и выплат за месяц
          </span>
        </div>
      </TableCell>
    </TableRow>

    <!-- Id уникальны внутри своей таблицы, но не между двумя — префикс вида
         сохраняет ключ уникальным, когда у часов и выплаты совпал id. -->
    <template v-else>
      <TableRow
        v-for="entry in entries"
        :key="`${entry.kind}-${entry.id}`"
        class="bg-muted hover:bg-muted/70"
      >
        <TableCell class="py-2 pr-4 pl-6 align-middle whitespace-normal">
          <div class="border-l-2 border-muted-foreground/30 pl-4">
            <div class="tabular-nums">{{ formatDate(salaryEntryDate(entry)) }}</div>
            <div v-if="entry.note" class="text-xs text-muted-foreground">{{ entry.note }}</div>
          </div>
        </TableCell>
        <TableCell class="px-4 py-2 text-right align-middle tabular-nums text-muted-foreground">
          {{ entry.kind === 'hours' ? formatAmount(entry.rateSnapshot) : '—' }}
        </TableCell>
        <TableCell class="px-4 py-2 text-right align-middle tabular-nums">
          {{ entry.kind === 'hours' ? formatHours(entry.minutes) : '—' }}
        </TableCell>
        <TableCell class="px-4 py-2 text-right align-middle tabular-nums text-muted-foreground">
          {{ entry.kind === 'hours' ? formatEntryAmount(entry.minutes, entry.rateSnapshot) : '—' }}
        </TableCell>
        <TableCell
          class="px-4 py-2 text-right align-middle tabular-nums"
          :class="{
            'text-muted-foreground': entry.kind === 'hours',
            'text-destructive': entry.kind === 'payout' && entry.amount < 0,
          }"
        >
          {{ entry.kind === 'payout' ? formatSigned(entry.amount) : '—' }}
        </TableCell>
        <TableCell class="px-4 py-2 text-right align-middle text-muted-foreground">—</TableCell>
        <TableCell class="px-4 py-2 text-right align-middle">
          <div class="inline-flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              :title="entry.kind === 'hours' ? 'Редактировать запись' : 'Редактировать выплату'"
              :aria-label="`${
                entry.kind === 'hours' ? 'Редактировать запись' : 'Редактировать выплату'
              } за ${formatDate(salaryEntryDate(entry))}`"
              @click="emit('edit', entry)"
            >
              <Pencil class="size-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              :title="entry.kind === 'hours' ? 'Удалить запись' : 'Удалить выплату'"
              :aria-label="`${
                entry.kind === 'hours' ? 'Удалить запись' : 'Удалить выплату'
              } за ${formatDate(salaryEntryDate(entry))}`"
              @click="emit('delete', entry)"
            >
              <Trash2 class="size-3.5" />
            </Button>
          </div>
        </TableCell>
      </TableRow>
    </template>
  </template>
</template>
