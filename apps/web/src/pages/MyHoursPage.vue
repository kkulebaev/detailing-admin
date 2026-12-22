<script setup lang="ts">
import { computed, ref } from 'vue'
import { ClockPlus, Inbox, Link2Off, Pencil, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import {
  SELF_EDIT_WINDOW_DAYS,
  salaryEntryDate,
  type SalaryEntry,
  type WorkHours,
} from '@detailing-admin/shared'
import { deleteMyWorkHours } from '@/lib/me-api'
import { useInvalidateMySalary, useMySalaryQuery } from '@/lib/queries'
import { buildMonthOptions, currentMonthKey, formatMonthAccusative } from '@/lib/month-options'
import { monthParam, useQueryParam } from '@/composables/use-query-param'
import { formatAmount, formatSigned } from '@/lib/money'
import { formatIsoDate } from '@/lib/date'
import { formatEntryAmount, formatHours } from '@/lib/salary-format'
import WorkHoursFormDialog from '@/components/WorkHoursFormDialog.vue'
import ProgressLine from '@/components/ProgressLine.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import MonthSelect from '@/components/MonthSelect.vue'
import { useDeleteConfirm } from '@/composables/use-delete-confirm'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import SkeletonLine from '@/components/SkeletonLine.vue'
import LoadingText from '@/components/LoadingText.vue'
import { usePending } from '@/composables/use-pending'
import { useSkeleton } from '@/composables/use-skeleton'
import { boneWidth } from '@/lib/bone-width'

// Будущие месяцы бессмысленны для уже отработанных часов.
const monthOptions = buildMonthOptions(0)
const month = ref(currentMonthKey())
useQueryParam('month', month, monthParam(monthOptions, currentMonthKey))

const invalidateMySalary = useInvalidateMySalary()
const {
  data: queryData,
  error: queryError,
  asyncStatus,
  isPlaceholderData,
} = useMySalaryQuery(month)

const salary = computed(() => {
  const r = queryData.value
  return r?.ok ? r : null
})

const errorMessage = computed<string | null>(() => {
  if (queryError.value) return 'Сетевая ошибка при загрузке часов'
  const r = queryData.value
  if (!r || r.ok) return null
  if (r.error === 'unavailable') return r.message || 'База данных недоступна'
  return 'Не удалось загрузить часы'
})

const loading = computed(
  () => asyncStatus.value === 'loading' && queryData.value === undefined && !queryError.value,
)
const { showSkeleton, handoff } = useSkeleton(loading)

// Другой период или фильтр: на экране еще прошлые данные.
const { progress, dimmed } = usePending(isPlaceholderData)

const selfWindow = computed(() =>
  salary.value
    ? { editableFrom: salary.value.editableFrom, editableTo: salary.value.editableTo }
    : undefined,
)

function isEditable(entry: SalaryEntry): entry is SalaryEntry & { kind: 'hours' } {
  const w = selfWindow.value
  return (
    entry.kind === 'hours' &&
    !!w &&
    entry.workDate >= w.editableFrom &&
    entry.workDate <= w.editableTo
  )
}

function formatDate(iso: string): string {
  return formatIsoDate(iso, { day: 'numeric', month: 'long' })
}

// ── Добавление и правка ────────────────────────────────────────────────────
const hoursDialogOpen = ref(false)
const editingHours = ref<WorkHours | null>(null)

function openAdd() {
  editingHours.value = null
  hoursDialogOpen.value = true
}

function openEdit(entry: SalaryEntry & { kind: 'hours' }) {
  editingHours.value = entry
  hoursDialogOpen.value = true
}

// ── Удаление ───────────────────────────────────────────────────────────────
const {
  open: deleteDialogOpen,
  target: deleteTarget,
  deleting,
  error: deleteError,
  ask: askDelete,
  onOpenChange: onDeleteDialogOpenChange,
  confirm: confirmDelete,
} = useDeleteConfirm<WorkHours>({
  remove: async (target) => {
    const result = await deleteMyWorkHours(target.id)
    if (result.ok || result.error === 'not_found') {
      toast.success(result.ok ? 'Запись удалена' : 'Запись уже удалена')
      return null
    }
    if (result.error === 'validation') {
      return result.reason === 'outside_window'
        ? 'Эту запись уже нельзя удалить — обратитесь к администратору'
        : 'Аккаунт не привязан к мастеру'
    }
    return result.error === 'unavailable' ? result.message : 'Не удалось удалить запись'
  },
  refresh: invalidateMySalary,
  failure: 'Не удалось удалить запись',
})
</script>

<template>
  <div class="text-foreground p-2 sm:p-8">
    <ProgressLine :active="progress" label="Обновление данных" />
    <div class="mx-auto max-w-2xl">
      <header class="mb-6">
        <h1 class="text-2xl font-semibold">Мои часы</h1>
        <p v-if="showSkeleton || salary?.master" class="text-sm text-muted-foreground">
          <LoadingText :loading="showSkeleton" :handoff="handoff" skeleton-class="w-28">
            {{ salary?.master?.name }}
          </LoadingText>
        </p>
      </header>

      <Alert v-if="errorMessage" variant="destructive" class="mb-4">
        <AlertTitle>Ошибка</AlertTitle>
        <AlertDescription>{{ errorMessage }}</AlertDescription>
      </Alert>

      <Empty v-else-if="salary && !salary.master" class="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Link2Off />
          </EmptyMedia>
          <EmptyTitle>Аккаунт не привязан к мастеру</EmptyTitle>
          <EmptyDescription>
            Попросите администратора выбрать ваш аккаунт в карточке мастера в разделе «Мастера»
          </EmptyDescription>
        </EmptyHeader>
      </Empty>

      <template v-else>
        <div class="mb-4 flex flex-wrap items-end gap-3">
          <MonthSelect v-model="month" :options="monthOptions" />
          <Button
            size="sm"
            class="w-full sm:ml-auto sm:w-auto"
            :disabled="salary?.hourlyRate == null"
            @click="openAdd"
          >
            <ClockPlus class="size-4" /> Добавить часы
          </Button>
        </div>

        <p v-if="salary && salary.hourlyRate == null" class="mb-4 text-sm text-muted-foreground">
          Ставка еще не задана — внести часы можно будет после того, как администратор ее укажет
        </p>

        <section
          class="mb-6 grid grid-cols-2 gap-3 transition-opacity duration-200"
          :class="{ 'opacity-60': dimmed }"
          :aria-busy="dimmed"
        >
          <Card>
            <CardHeader class="p-3">
              <CardDescription>Часы</CardDescription>
              <CardTitle class="text-xl tabular-nums"
                ><LoadingText
                  :loading="showSkeleton || !salary"
                  :handoff="handoff"
                  skeleton-class="w-16"
                  ><template v-if="salary">{{
                    formatHours(salary.totalMinutes)
                  }}</template></LoadingText
                ></CardTitle
              >
            </CardHeader>
          </Card>
          <Card>
            <CardHeader class="p-3">
              <CardDescription>
                За часы<template v-if="salary?.hourlyRate != null">
                  · {{ formatAmount(salary.hourlyRate) }} ₽/ч</template
                >
              </CardDescription>
              <CardTitle class="text-xl tabular-nums"
                ><LoadingText
                  :loading="showSkeleton || !salary"
                  :handoff="handoff"
                  skeleton-class="w-24"
                  ><template v-if="salary"
                    >{{ formatAmount(salary.hoursSalary) }} ₽</template
                  ></LoadingText
                ></CardTitle
              >
            </CardHeader>
          </Card>
          <Card>
            <CardHeader class="p-3">
              <CardDescription>Премии и вычеты</CardDescription>
              <CardTitle
                class="text-xl tabular-nums"
                :class="{ 'text-destructive': (salary?.payoutsTotal ?? 0) < 0 }"
              >
                <LoadingText
                  :loading="showSkeleton || !salary"
                  :handoff="handoff"
                  skeleton-class="w-20"
                  ><template v-if="salary">{{
                    salary.payoutsTotal === 0 ? '—' : `${formatSigned(salary.payoutsTotal)} ₽`
                  }}</template></LoadingText
                >
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader class="p-3">
              <CardDescription
                >Итого за {{ formatMonthAccusative(salary?.month ?? month) }}</CardDescription
              >
              <CardTitle
                class="text-xl tabular-nums"
                :class="{ 'text-destructive': (salary?.total ?? 0) < 0 }"
              >
                <LoadingText
                  :loading="showSkeleton || !salary"
                  :handoff="handoff"
                  skeleton-class="w-24"
                  ><template v-if="salary"
                    >{{ formatAmount(salary.total) }} ₽</template
                  ></LoadingText
                >
              </CardTitle>
            </CardHeader>
          </Card>
        </section>

        <section>
          <h2 class="mb-1 text-sm font-medium text-muted-foreground">Записи</h2>
          <p class="mb-3 text-xs text-muted-foreground">
            Добавлять и править часы можно за последние {{ SELF_EDIT_WINDOW_DAYS }} дней. Более
            ранние записи исправляет администратор
          </p>

          <ul v-if="showSkeleton || !salary" class="divide-y rounded-md border" aria-hidden="true">
            <li v-for="i in 5" :key="i" class="flex items-start gap-2 py-2 pr-2 pl-3">
              <div class="min-w-0 flex-1">
                <SkeletonLine class="w-24 text-sm" />
                <SkeletonLine class="text-xs" :class="boneWidth(i + 1)" />
              </div>
              <SkeletonLine class="w-16 text-sm" />
            </li>
          </ul>

          <div
            v-else-if="salary.entries.length === 0"
            class="flex items-center gap-2 rounded-md border p-4 text-sm text-muted-foreground"
          >
            <Inbox class="size-4" /> Нет часов и выплат за месяц
          </div>

          <ul
            v-else
            class="divide-y rounded-md border transition-opacity duration-200"
            :class="{ handoff, 'opacity-60': dimmed }"
            :aria-busy="dimmed"
          >
            <li
              v-for="entry in [...salary.entries].reverse()"
              :key="`${entry.kind}-${entry.id}`"
              class="flex items-start gap-2 py-2 pr-2 pl-3"
            >
              <div class="min-w-0 flex-1">
                <div class="text-sm">{{ formatDate(salaryEntryDate(entry)) }}</div>
                <div class="text-xs text-muted-foreground tabular-nums">
                  <template v-if="entry.kind === 'hours'">
                    {{ formatHours(entry.minutes) }} ч × {{ formatAmount(entry.rateSnapshot) }} ₽
                  </template>
                  <template v-else>{{ entry.amount > 0 ? 'Премия' : 'Вычет' }}</template>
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

              <div v-if="isEditable(entry)" class="inline-flex shrink-0">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  :aria-label="`Редактировать часы за ${formatDate(entry.workDate)}`"
                  @click="openEdit(entry)"
                >
                  <Pencil class="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  :aria-label="`Удалить часы за ${formatDate(entry.workDate)}`"
                  @click="askDelete(entry)"
                >
                  <Trash2 class="size-3.5" />
                </Button>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>

    <WorkHoursFormDialog
      v-model:open="hoursDialogOpen"
      :editing="editingHours"
      :master-id="salary?.master?.id ?? null"
      :master-name="salary?.master?.name ?? ''"
      :self="selfWindow"
      @saved="invalidateMySalary"
    />

    <ConfirmDeleteDialog
      :open="deleteDialogOpen"
      title="Удалить запись?"
      :deleting="deleting"
      :error="deleteError"
      @update:open="onDeleteDialogOpenChange"
      @confirm="confirmDelete"
    >
      <template v-if="deleteTarget">
        Часы за {{ formatDate(deleteTarget.workDate) }} будут удалены. Действие нельзя отменить
      </template>
    </ConfirmDeleteDialog>
  </div>
</template>
