<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronRight, Clock, Info, Pencil, Plus, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { useDeleteConfirm } from '@/composables/use-delete-confirm'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import {
  deleteSection as apiDeleteSection,
  deleteService as apiDeleteService,
  type PricelistSection,
  type PricelistSectionRow,
  type PricelistService,
} from '@/lib/pricelist-api'
import { formatServiceDuration, servicePriceForClass } from '@detailing-admin/shared'
import type { CarClass } from '@detailing-admin/shared'
import { useInvalidatePricelist, usePricelistQuery } from '@/lib/queries'
import SectionFormDialog from './SectionFormDialog.vue'
import ServiceFormDialog from './ServiceFormDialog.vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import ConfirmDeleteDialog from '@/components/ConfirmDeleteDialog.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import SkeletonLine from '@/components/SkeletonLine.vue'
import SkeletonIcons from '@/components/SkeletonIcons.vue'
import { useSkeleton } from '@/composables/use-skeleton'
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

// Таблица прайса — восемь колонок и почти тысяча пикселей ширины, поэтому ниже
// 640px услуги показываются карточками. Данные и диалоги у раскладок общие.
const isWideScreen = useMediaQuery('(min-width: 640px)')

const { data: queryData, error: queryError, asyncStatus } = usePricelistQuery()
const invalidatePricelist = useInvalidatePricelist()

const sections = computed<PricelistSection[]>(() => {
  const r = queryData.value
  return r?.ok ? r.sections : []
})

const loading = computed(() => asyncStatus.value === 'loading' && queryData.value === undefined)
const { showSkeleton, handoff } = useSkeleton(loading)

const error = computed<string | null>(() => {
  if (queryError.value) return 'Сетевая ошибка при загрузке прайс-листа'
  const r = queryData.value
  if (!r || r.ok) return null
  if (r.error === 'unavailable') return r.message || 'База данных недоступна'
  return 'Не удалось загрузить прайс-лист'
})

const sectionDialogOpen = ref(false)
const sectionEditing = ref<PricelistSectionRow | null>(null)

const serviceDialogOpen = ref(false)
const serviceEditing = ref<PricelistService | null>(null)
const serviceDefaultSectionId = ref<number | null>(null)

// Таблица и мобильный список показывают одни и те же кнопки раздела и услуги.
// props объявлены явно: иначе Vue считает их атрибутами, а у шаблона нет одного корня.
const [DefineSectionActions, ReuseSectionActions] = createReusableTemplate<{
  section: PricelistSection
}>({ props: { section: { type: Object, required: true } } })
const [DefineServiceActions, ReuseServiceActions] = createReusableTemplate<{
  svc: PricelistService
}>({ props: { svc: { type: Object, required: true } } })

type DeleteTarget =
  | { kind: 'section'; id: number; name: string }
  | { kind: 'service'; id: number; name: string }

const totalServices = computed(() => sections.value.reduce((acc, s) => acc + s.services.length, 0))

const CLASS_COLUMNS: readonly CarClass[] = [1, 2, 3, 4]
const CLASS_NUMERALS: Record<CarClass, string> = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' }

function classLabel(cls: CarClass): string {
  return `${CLASS_NUMERALS[cls]} кл.`
}

const priceFormatter = new Intl.NumberFormat('ru-RU')

function formatClassPrice(svc: PricelistService, cls: CarClass): string {
  const { min, max } = servicePriceForClass(svc, cls)
  if (max === null) return `${priceFormatter.format(min)} ₽`
  return `${priceFormatter.format(min)} – ${priceFormatter.format(max)} ₽`
}

// Соседние классы с одинаковой ценой сливаются в одну строку: почти треть услуг
// стоит одинаково во всех четырех классах, еще у трети совпадают I–II и III–IV,
// и в карточке сетка из четырех одинаковых чисел только мешает читать.
// Сравниваем готовые строки — одинаковая пара min/max дает одинаковый текст.
function priceGroups(svc: PricelistService): { label: string; price: string }[] {
  const groups: { classes: CarClass[]; price: string }[] = []
  for (const cls of CLASS_COLUMNS) {
    const price = formatClassPrice(svc, cls)
    const last = groups[groups.length - 1]
    if (last && last.price === price) last.classes.push(cls)
    else groups.push({ classes: [cls], price })
  }
  return groups.map(({ classes, price }) => {
    const first = classes[0]
    const last = classes[classes.length - 1]
    if (classes.length === CLASS_COLUMNS.length) return { label: 'Все классы', price }
    const label =
      classes.length === 1
        ? classLabel(first)
        : `${CLASS_NUMERALS[first]}–${CLASS_NUMERALS[last]} кл.`
    return { label, price }
  })
}

// Девять разделов и почти сотня услуг — на телефоне это бесконечная лента,
// поэтому в компактной раскладке разделы свернуты и работают как оглавление.
// На широком экране состояние не используется: таблица всегда развернута.
const openSections = ref<Set<number>>(new Set())

function toggleSection(sectionId: number) {
  const next = new Set(openSections.value)
  if (next.has(sectionId)) next.delete(sectionId)
  else next.add(sectionId)
  openSections.value = next
}

function openCreateSection() {
  sectionEditing.value = null
  sectionDialogOpen.value = true
}

function openEditSection(section: PricelistSection) {
  sectionEditing.value = { id: section.id, name: section.name }
  sectionDialogOpen.value = true
}

function openCreateService(defaultSectionId: number | null) {
  serviceEditing.value = null
  serviceDefaultSectionId.value = defaultSectionId
  serviceDialogOpen.value = true
  // Иначе в компактной раскладке новая услуга уедет в свернутый раздел и
  // сохранение будет выглядеть как «ничего не произошло».
  if (defaultSectionId != null && !openSections.value.has(defaultSectionId)) {
    toggleSection(defaultSectionId)
  }
}

function openEditService(svc: PricelistService) {
  serviceEditing.value = svc
  serviceDefaultSectionId.value = svc.sectionId
  serviceDialogOpen.value = true
}

function askDeleteSection(section: PricelistSection) {
  askDelete({ kind: 'section', id: section.id, name: section.name })
}

function askDeleteService(svc: PricelistService) {
  askDelete({ kind: 'service', id: svc.id, name: svc.name })
}

const {
  open: deleteDialogOpen,
  target: deleteTarget,
  deleting,
  error: deleteError,
  ask: askDelete,
  onOpenChange: onDeleteDialogOpenChange,
  confirm: confirmDelete,
} = useDeleteConfirm<DeleteTarget>({
  remove: async (target) => {
    const result =
      target.kind === 'section'
        ? await apiDeleteSection(target.id)
        : await apiDeleteService(target.id)

    if (result.ok) {
      toast.success(target.kind === 'section' ? 'Раздел удален' : 'Услуга удалена')
      return null
    }

    if (result.error === 'not_found') {
      // Уже удалено — пользователь этого и хотел; закрываем и обновляем.
      toast.error('Запись уже удалена')
      return null
    }

    // Настоящая ошибка — оставляем диалог открытым и показываем причину в нем.
    if (result.error === 'conflict' && result.reason === 'has_services') {
      return 'Сначала удалите услуги из раздела'
    }
    return result.error === 'unavailable' ? result.message : 'Не удалось удалить'
  },
  refresh: invalidatePricelist,
  failure: 'Не удалось удалить',
})
</script>

<template>
  <div class="text-foreground p-2 sm:p-8">
    <DefineSectionActions v-slot="{ section }">
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="`Редактировать раздел ${section.name}`"
        @click="openEditSection(section)"
      >
        <Pencil class="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="`Удалить раздел ${section.name}`"
        @click="askDeleteSection(section)"
      >
        <Trash2 class="size-3.5" />
      </Button>
    </DefineSectionActions>

    <DefineServiceActions v-slot="{ svc }">
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="`Редактировать услугу ${svc.name}`"
        @click="openEditService(svc)"
      >
        <Pencil class="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        :aria-label="`Удалить услугу ${svc.name}`"
        @click="askDeleteService(svc)"
      >
        <Trash2 class="size-3.5" />
      </Button>
    </DefineServiceActions>

    <div>
      <header class="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold">Прайс-лист</h1>
          <p v-if="!error" class="mt-1 text-sm text-muted-foreground">
            <SkeletonLine v-if="showSkeleton" class="w-44" />
            <template v-else>
              Разделов: {{ sections.length }} · Услуг: {{ totalServices }}
            </template>
          </p>
        </div>
        <div class="flex gap-2">
          <Button variant="outline" size="sm" @click="openCreateSection">
            <Plus class="size-4" /> Раздел
          </Button>
          <Button
            variant="outline"
            size="sm"
            :disabled="sections.length === 0"
            @click="openCreateService(null)"
          >
            <Plus class="size-4" /> Услуга
          </Button>
        </div>
      </header>

      <Alert v-if="error" variant="destructive">
        <AlertTitle>Не удалось загрузить прайс-лист</AlertTitle>
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>

      <div v-else-if="isWideScreen" class="overflow-hidden rounded-md border border-border">
        <Table>
          <colgroup>
            <col class="w-72" />
            <col v-for="c in CLASS_COLUMNS" :key="c" class="w-36" />
            <col class="w-28" />
            <col class="w-16 md:w-auto" />
            <col class="w-24" />
          </colgroup>
          <TableHeader class="bg-muted/50">
            <TableRow>
              <TableHead class="px-4">Услуга</TableHead>
              <TableHead v-for="c in CLASS_COLUMNS" :key="c" class="px-4 text-right">
                {{ classLabel(c) }}
              </TableHead>
              <TableHead class="px-4 text-right">Время</TableHead>
              <TableHead class="px-4 text-center md:text-left">
                <span class="hidden md:inline">Примечание</span>
                <span class="md:hidden">Прим.</span>
              </TableHead>
              <TableHead class="px-4 text-right">Действия</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody :class="{ handoff }">
            <template v-if="showSkeleton">
              <template v-for="group in 2" :key="group">
                <TableRow class="bg-muted/30 hover:bg-muted/30" aria-hidden="true">
                  <TableHead colspan="8" class="px-4 text-xs">
                    <div class="flex items-center justify-between gap-2">
                      <SkeletonLine class="w-32" />
                      <div class="flex items-center gap-1"><SkeletonIcons :count="3" /></div>
                    </div>
                  </TableHead>
                </TableRow>
                <TableRow v-for="i in 5" :key="i" class="align-top" aria-hidden="true">
                  <TableCell class="px-4"><SkeletonLine :class="boneWidth(i + group)" /></TableCell>
                  <TableCell v-for="c in CLASS_COLUMNS" :key="c" class="px-4">
                    <SkeletonLine class="ml-auto w-16" />
                  </TableCell>
                  <TableCell class="px-4"><SkeletonLine class="ml-auto w-14" /></TableCell>
                  <TableCell class="px-4 text-xs"><SkeletonLine class="w-8 md:w-40" /></TableCell>
                  <TableCell class="px-4 text-right">
                    <div class="inline-flex gap-1"><SkeletonIcons :count="2" /></div>
                  </TableCell>
                </TableRow>
              </template>
            </template>
            <TableEmpty v-else-if="sections.length === 0" :colspan="8">
              Прайс-лист пуст
            </TableEmpty>
            <template v-else>
              <template v-for="section in sections" :key="section.id">
                <TableRow class="bg-muted/30 hover:bg-muted/30">
                  <TableHead
                    scope="colgroup"
                    colspan="8"
                    class="px-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span>{{ section.name }}</span>
                      <div class="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          class="h-7"
                          @click="openCreateService(section.id)"
                        >
                          <Plus class="size-3.5" /> Услуга
                        </Button>
                        <ReuseSectionActions :section="section" />
                      </div>
                    </div>
                  </TableHead>
                </TableRow>
                <TableRow v-for="svc in section.services" :key="svc.id" class="align-top">
                  <TableCell class="px-4 font-medium whitespace-normal">
                    {{ svc.name }}
                    <Badge
                      v-if="svc.countable"
                      variant="secondary"
                      class="ml-1.5 align-middle font-normal tabular-nums"
                      title="Можно указать количество в записи"
                    >
                      ×N
                    </Badge>
                  </TableCell>
                  <TableCell
                    v-for="c in CLASS_COLUMNS"
                    :key="c"
                    class="px-4 text-right tabular-nums whitespace-nowrap"
                  >
                    {{ formatClassPrice(svc, c) }}
                  </TableCell>
                  <TableCell
                    class="px-4 text-right tabular-nums whitespace-nowrap"
                    :class="{ 'text-muted-foreground': svc.durationMinutes === null }"
                  >
                    {{
                      svc.durationMinutes === null
                        ? '—'
                        : formatServiceDuration(svc.durationMinutes)
                    }}
                  </TableCell>
                  <TableCell class="px-4 text-xs text-muted-foreground whitespace-pre-line">
                    <span class="hidden md:inline">{{ svc.description || '' }}</span>
                    <div class="flex justify-center md:hidden">
                      <Popover v-if="svc.description">
                        <PopoverTrigger as-child>
                          <Button
                            variant="outline"
                            size="icon-sm"
                            :aria-label="`Примечание к услуге ${svc.name}`"
                          >
                            <Info class="size-4" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent
                          align="center"
                          class="w-64 text-xs text-muted-foreground whitespace-pre-line"
                        >
                          {{ svc.description }}
                        </PopoverContent>
                      </Popover>
                    </div>
                  </TableCell>
                  <TableCell class="px-4 text-right">
                    <div class="inline-flex gap-1">
                      <ReuseServiceActions :svc="svc" />
                    </div>
                  </TableCell>
                </TableRow>
              </template>
            </template>
          </TableBody>
        </Table>
      </div>

      <!-- Компактная раскладка: раздел — сворачиваемая группа, услуга — карточка
           с ценами по классам сеткой 2×2 под названием. Примечание остается под
           кнопкой: у большинства услуг это несколько строк текста. -->
      <div v-else class="overflow-hidden rounded-md border border-border">
        <!-- Разделы изначально свернуты, поэтому грузятся только их шапки. -->
        <template v-if="showSkeleton">
          <div
            v-for="i in 8"
            :key="i"
            class="flex items-center gap-1 border-b border-border bg-muted/50 py-1.5 pr-1 pl-2 last:border-b-0"
            aria-hidden="true"
          >
            <div class="min-w-0 flex-1 pl-6 text-xs"><SkeletonLine :class="boneWidth(i)" /></div>
            <SkeletonIcons :count="3" />
          </div>
        </template>

        <p
          v-else-if="sections.length === 0"
          class="px-4 py-8 text-center text-sm text-muted-foreground"
        >
          Прайс-лист пуст
        </p>

        <div v-else :class="{ handoff }">
          <div
            v-for="section in sections"
            :key="section.id"
            class="border-b border-border last:border-b-0"
          >
            <div class="flex items-center gap-1 bg-muted/50 py-1.5 pr-1 pl-2">
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
                :aria-expanded="openSections.has(section.id)"
                @click="toggleSection(section.id)"
              >
                <ChevronRight
                  class="size-4 shrink-0 text-muted-foreground transition-transform"
                  :class="{ 'rotate-90': openSections.has(section.id) }"
                />
                <span
                  class="min-w-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                >
                  {{ section.name }}
                </span>
                <span class="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {{ section.services.length }}
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-label="`Добавить услугу в раздел ${section.name}`"
                @click="openCreateService(section.id)"
              >
                <Plus class="size-3.5" />
              </Button>
              <ReuseSectionActions :section="section" />
            </div>

            <template v-if="openSections.has(section.id)">
              <p
                v-if="section.services.length === 0"
                class="border-t border-border px-3 py-3 text-sm text-muted-foreground"
              >
                В разделе нет услуг
              </p>
              <div
                v-for="svc in section.services"
                :key="svc.id"
                class="border-t border-border px-3 py-2.5"
              >
                <div class="flex items-start gap-1">
                  <div class="min-w-0 flex-1 pt-1 font-medium">
                    {{ svc.name }}
                    <Badge
                      v-if="svc.countable"
                      variant="secondary"
                      class="ml-1.5 align-middle font-normal tabular-nums"
                      title="Можно указать количество в записи"
                    >
                      ×N
                    </Badge>
                  </div>
                  <div class="inline-flex shrink-0">
                    <Popover v-if="svc.description">
                      <PopoverTrigger as-child>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          :aria-label="`Примечание к услуге ${svc.name}`"
                        >
                          <Info class="size-3.5" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        class="w-72 text-xs text-muted-foreground whitespace-pre-line"
                      >
                        {{ svc.description }}
                      </PopoverContent>
                    </Popover>
                    <ReuseServiceActions :svc="svc" />
                  </div>
                </div>

                <!-- Одна цена на все классы занимает строку целиком, две и больше
                   встают в две колонки. -->
                <div
                  class="mt-1 grid gap-x-4"
                  :class="priceGroups(svc).length === 1 ? 'grid-cols-1' : 'grid-cols-2'"
                >
                  <div
                    v-for="group in priceGroups(svc)"
                    :key="group.label"
                    class="flex items-baseline justify-between gap-2 text-sm"
                  >
                    <span class="text-xs text-muted-foreground">{{ group.label }}</span>
                    <span class="tabular-nums">{{ group.price }}</span>
                  </div>
                </div>
                <p
                  v-if="svc.durationMinutes !== null"
                  class="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums"
                >
                  <Clock class="size-3.5" aria-hidden="true" />
                  <span class="sr-only">Время работ:</span>
                  {{ formatServiceDuration(svc.durationMinutes) }}
                  <template v-if="svc.countable">на единицу</template>
                </p>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>

    <SectionFormDialog
      v-model:open="sectionDialogOpen"
      :section="sectionEditing"
      @saved="invalidatePricelist"
    />

    <ServiceFormDialog
      v-model:open="serviceDialogOpen"
      :service="serviceEditing"
      :default-section-id="serviceDefaultSectionId"
      :sections="sections"
      @saved="invalidatePricelist"
    />

    <ConfirmDeleteDialog
      :open="deleteDialogOpen"
      :title="deleteTarget?.kind === 'section' ? 'Удалить раздел?' : 'Удалить услугу?'"
      :deleting="deleting"
      :error="deleteError"
      @update:open="onDeleteDialogOpenChange"
      @confirm="confirmDelete"
    >
      <template v-if="deleteTarget?.kind === 'section'">
        Раздел «{{ deleteTarget.name }}» будет удален. Действие нельзя отменить. Удалить раздел
        можно только если в нем не осталось услуг
      </template>
      <template v-else-if="deleteTarget">
        Услуга «{{ deleteTarget.name }}» будет удалена. Действие нельзя отменить
      </template>
    </ConfirmDeleteDialog>
  </div>
</template>
