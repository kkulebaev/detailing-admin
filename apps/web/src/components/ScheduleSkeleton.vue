<script setup lang="ts">
import SkeletonLine from '@/components/SkeletonLine.vue'
import { Skeleton } from '@/components/ui/skeleton'
import { boneWidth } from '@/lib/bone-width'

// Месяц известен до ответа сервера, поэтому сетка сразу настоящего размера.
defineProps<{
  wide: boolean
  days: { iso: string }[]
  leadingBlanks: number
  masterCount: number
  withModes: boolean
}>()
</script>

<template>
  <div v-if="wide" class="overflow-x-auto rounded-md border border-border" aria-hidden="true">
    <table class="border-collapse text-sm">
      <thead>
        <tr class="border-b border-border">
          <th class="min-w-44 px-3 py-2"><SkeletonLine class="w-16" /></th>
          <th v-for="d in days" :key="d.iso" class="w-10 min-w-10 px-0 py-1 font-normal">
            <SkeletonLine class="mx-auto w-4 text-xs" />
            <span class="flex h-6 items-center"><SkeletonLine class="mx-auto w-4" /></span>
          </th>
          <th class="min-w-20 px-3 py-2"><SkeletonLine class="ml-auto w-10" /></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="i in masterCount" :key="i" class="border-b border-border last:border-b-0">
          <td class="px-3 py-1.5"><SkeletonLine :class="boneWidth(i)" /></td>
          <td v-for="d in days" :key="d.iso" class="p-0.5"><Skeleton class="size-9" /></td>
          <td class="px-3"><SkeletonLine class="ml-auto w-5" /></td>
        </tr>
      </tbody>
    </table>
  </div>

  <div v-else class="rounded-md border border-border p-3" aria-hidden="true">
    <Skeleton v-if="withModes" class="mb-3 h-11 w-full" />
    <div class="mb-2 grid grid-cols-7 gap-1 text-xs">
      <SkeletonLine v-for="i in 7" :key="i" class="mx-auto w-4" />
    </div>
    <div class="grid grid-cols-7 gap-1">
      <div v-for="n in leadingBlanks" :key="`blank-${n}`" />
      <Skeleton v-for="d in days" :key="d.iso" class="h-11" />
    </div>
  </div>
</template>
