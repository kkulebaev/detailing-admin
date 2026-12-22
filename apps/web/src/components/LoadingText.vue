<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import SkeletonLine from '@/components/SkeletonLine.vue'

// Значение внутри уже показанной карточки: подпись стоит на месте, грузится только оно.
defineProps<{ loading: boolean; handoff: boolean; skeletonClass: HTMLAttributes['class'] }>()
</script>

<template>
  <SkeletonLine v-if="loading" :class="skeletonClass" />
  <span v-else :class="{ 'handoff-in': handoff }"><slot /></span>
</template>
