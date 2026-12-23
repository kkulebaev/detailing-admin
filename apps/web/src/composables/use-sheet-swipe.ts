import { useEventListener } from '@vueuse/core'

const MOVEMENT_VAR = '--drawer-swipe-movement-y'
const EXIT_VAR = '--sheet-exit'
const CLOSE_SHARE = 0.25
const FLICK_VELOCITY = 0.4
const VELOCITY_WINDOW_MS = 80
const EXIT_MS = { min: 180, max: 350 }
// Наклон cubic-bezier(0.32, 0.72, 0, 1) в начале: с ним шторка уходит с той же скоростью, с
// какой ее отпустил палец.
const CURVE_START_SLOPE = 0.72 / 0.32

interface Sample {
  y: number
  time: number
}

interface Swipe {
  drawer: HTMLElement
  overlay: HTMLElement | null
  height: number
  samples: Sample[]
}

function releaseVelocity(samples: Sample[], now: number) {
  const recent = samples.filter((sample) => now - sample.time <= VELOCITY_WINDOW_MS)
  const last = recent.at(-1)
  if (!last) return 0
  const first = recent.length > 1 ? recent[0] : samples.at(-2)
  if (!first || last.time <= first.time) return 0
  return (last.y - first.y) / (last.time - first.time)
}

// Палец ведет reka, а здесь решается, чем кончится жест: reka судит по средней скорости и
// половине высоты, не замечает разворота и не двигает вслед за пальцем затемнение.
export function useSheetSwipe(isOpen: () => boolean, close: () => void) {
  let swipe: Swipe | null = null

  function start(): Swipe | null {
    const drawer = document.querySelector<HTMLElement>('[data-slot=drawer-content]')
    if (!drawer) return null
    const overlay = document.querySelector<HTMLElement>('[data-slot=drawer-overlay]')
    return { drawer, overlay, height: drawer.offsetHeight, samples: [] }
  }

  function settle({ overlay }: Swipe) {
    overlay?.style.removeProperty('transition')
    overlay?.style.removeProperty('opacity')
  }

  // Слушатели на document срабатывают после обработчиков reka на самой шторке: сдвиг уже
  // записан, а при отпускании уже сброшен.
  useEventListener(
    document,
    'touchmove',
    (event) => {
      if (!isOpen()) return
      const current = swipe ?? start()
      if (!current) return
      const y = Number.parseFloat(current.drawer.style.getPropertyValue(MOVEMENT_VAR))
      if (!swipe && !y) return
      swipe = current
      current.samples.push({ y, time: event.timeStamp })
      if (!current.overlay) return
      current.overlay.style.transition = 'none'
      current.overlay.style.opacity = `${1 - Math.max(0, y) / current.height}`
    },
    { passive: true },
  )

  useEventListener(document, 'touchend', (event) => {
    const ended = swipe
    swipe = null
    if (!ended) return
    const y = ended.samples.at(-1)?.y ?? 0
    const velocity = releaseVelocity(ended.samples, event.timeStamp)
    const flicked = velocity > FLICK_VELOCITY
    const pulledFar = y > ended.height * CLOSE_SHARE && velocity > -0.1
    settle(ended)
    if (y <= 0 || !(flicked || pulledFar)) return
    const matched = velocity > 0 ? (CURVE_START_SLOPE * (ended.height - y)) / velocity : Infinity
    const exit = Math.min(EXIT_MS.max, Math.max(EXIT_MS.min, matched))
    for (const el of [ended.drawer, ended.overlay]) el?.style.setProperty(EXIT_VAR, `${exit}ms`)
    // reka уже обнулила сдвиг: если браузер пересчитает стили до закрытия, шторка подскочит.
    ended.drawer.style.setProperty(MOVEMENT_VAR, `${y}px`)
    close()
  })

  useEventListener(document, 'touchcancel', () => {
    if (swipe) settle(swipe)
    swipe = null
  })

  return { isSwiping: () => swipe !== null }
}
