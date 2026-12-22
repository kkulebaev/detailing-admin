import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, type EffectScope } from 'vue'
import { useSkeleton } from '@/composables/use-skeleton'

let scope: EffectScope

async function advance(ms: number) {
  vi.advanceTimersByTime(ms)
  await nextTick()
}

function setup(initial = true) {
  const loading = ref(initial)
  const state = scope.run(() => useSkeleton(loading))!
  return { loading, ...state }
}

describe('useSkeleton', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    scope = effectScope()
  })
  afterEach(() => {
    scope.stop()
    vi.useRealTimers()
  })

  it('занимает место с первого кадра загрузки', () => {
    expect(setup().showSkeleton.value).toBe(true)
  })

  it('не показывает скелетон поверх данных из кэша', async () => {
    const { showSkeleton, handoff } = setup(false)
    await advance(1000)
    expect(showSkeleton.value).toBe(false)
    expect(handoff.value).toBe(false)
  })

  it('уступает быстрому ответу сразу и без анимации', async () => {
    const { loading, showSkeleton, handoff } = setup()
    await advance(299)
    loading.value = false
    await nextTick()
    expect(showSkeleton.value).toBe(false)
    expect(handoff.value).toBe(false)
  })

  it('показанный скелетон держит полсекунды и передает место контенту', async () => {
    const { loading, showSkeleton, handoff } = setup()
    await advance(310)
    loading.value = false
    await advance(480)
    expect(showSkeleton.value).toBe(true)
    await advance(20)
    expect(showSkeleton.value).toBe(false)
    expect(handoff.value).toBe(true)
    await advance(500)
    expect(handoff.value).toBe(false)
  })

  it('после долгой загрузки не задерживает контент', async () => {
    const { loading, showSkeleton } = setup()
    await advance(3000)
    loading.value = false
    await nextTick()
    expect(showSkeleton.value).toBe(false)
  })
})
