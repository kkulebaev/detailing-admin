<script setup lang="ts">
import SkeletonIcons from '@/components/SkeletonIcons.vue'
import SkeletonLine from '@/components/SkeletonLine.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { TableCell, TableRow } from '@/components/ui/table'
import { boneWidth } from '@/lib/bone-width'

// Повторяет строки `BookingsPage`: при правке ячеек там меняйте и здесь.
defineProps<{ compact: boolean; canSeeAmounts: boolean; canEdit: boolean; isAdmin: boolean }>()

const ROWS = 10
</script>

<template>
  <TableRow v-for="i in ROWS" :key="i" aria-hidden="true">
    <TableCell v-if="compact" class="px-3 py-2 whitespace-normal">
      <div class="flex items-center gap-2">
        <SkeletonLine class="w-20 shrink-0" />
        <div class="min-w-0 flex-1 text-sm"><SkeletonLine :class="boneWidth(i)" /></div>
        <SkeletonLine v-if="canSeeAmounts" class="w-16 shrink-0 text-sm" />
      </div>
      <div class="mt-0.5 flex items-center gap-2">
        <div class="min-w-0 flex-1"><SkeletonLine :class="boneWidth(i + 2)" /></div>
        <SkeletonLine class="w-16 shrink-0" />
      </div>
    </TableCell>
    <template v-else>
      <TableCell class="px-4 align-top"><SkeletonLine class="ml-auto w-5" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine class="w-20" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine class="w-10" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine :class="boneWidth(i)" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine class="w-full" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine :class="boneWidth(i + 1)" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine :class="boneWidth(i + 3)" /></TableCell>
      <TableCell v-if="canSeeAmounts" class="px-4 align-top">
        <SkeletonLine class="ml-auto w-14" />
      </TableCell>
      <TableCell class="px-4 align-top">
        <Skeleton v-if="canEdit" class="h-8 w-full" />
        <SkeletonLine v-else class="w-20" />
      </TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine :class="boneWidth(i + 2)" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine :class="boneWidth(i + 4)" /></TableCell>
      <TableCell class="px-4 align-top"><SkeletonLine :class="boneWidth(i)" /></TableCell>
      <TableCell v-if="canEdit" class="px-4 align-top text-right">
        <div class="inline-flex gap-2 sm:gap-1">
          <SkeletonIcons :count="isAdmin ? 3 : 2" item-class="size-10 sm:size-8" />
        </div>
      </TableCell>
    </template>
  </TableRow>
</template>
