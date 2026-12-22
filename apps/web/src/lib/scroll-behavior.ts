import type { RouteLocationNormalized, RouterScrollBehavior } from 'vue-router'

type SavedPosition = Parameters<RouterScrollBehavior>[2]

const RESTORE_TIMEOUT_MS = 1000

// К этому моменту оба маршрута уже загружены, а один компонент — это одна смонтированная
// страница: сменились фильтры в адресе или поверх списка открылась карточка клиента.
function isSamePage(to: RouteLocationNormalized, from: RouteLocationNormalized): boolean {
  const component = to.matched.at(-1)?.components?.default
  return component !== undefined && component === from.matched.at(-1)?.components?.default
}

function canReach(top: number): boolean {
  return document.documentElement.scrollHeight - window.innerHeight >= top
}

// По «Назад» страница сперва короче, чем была: данные еще грузятся. Ждем, пока она
// дорастет до прежнего места, но не дольше секунды и не споря с тем, кто уже листает сам.
export async function scrollPosition(
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  saved: SavedPosition,
  isCurrent: () => boolean,
): Promise<NonNullable<SavedPosition> | false> {
  if (isSamePage(to, from)) return false
  if (!saved) return { left: 0, top: 0 }

  const userTookOver = new AbortController()
  const { signal } = userTookOver
  const takeOver = () => userTookOver.abort()
  for (const type of ['wheel', 'touchstart', 'keydown']) {
    window.addEventListener(type, takeOver, { passive: true, signal })
  }
  const deadline = performance.now() + RESTORE_TIMEOUT_MS
  while (!canReach(saved.top) && !signal.aborted && isCurrent() && performance.now() < deadline) {
    await new Promise(requestAnimationFrame)
  }
  const abandoned = signal.aborted || !isCurrent()
  takeOver()
  return abandoned ? false : saved
}
