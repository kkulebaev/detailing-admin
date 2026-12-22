const LAUNCH_MS = 580
const SMOKE_MS = 600
// Фон трогается вместе с машиной, но обгоняет ее: приложение должно открыться скорее.
const REVEAL_MS = 380
// Доля старта, за которую машина приседает и откатывается перед рывком.
const WINDUP = 0.18
// Рывок с места: медленное начало, дальше только разгон.
const ACCELERATE = 'cubic-bezier(0.55, 0, 0.85, 0.4)'
const SPARKS = 24

// Клубы стартового залпа: куда долетают и до какого размера вырастают, в долях `unit`.
const BURST = [
  [-0.5, -0.4, 0.9],
  [0.2, -0.35, 0.8],
  [-1.1, -0.5, 1],
  [-0.2, -1, 1.1],
  [0.8, -0.4, 0.8],
  [-0.9, -1.2, 1],
  [-1.7, -0.4, 0.9],
  [0.5, -0.9, 0.9],
  [-1.6, -1.1, 1.1],
  [1.4, -0.3, 0.6],
  [-0.4, -1.7, 0.9],
  [-0.6, -0.2, 0.8],
] as const

function particles(parent: HTMLElement | undefined, count: number): HTMLElement[] {
  const items = Array.from({ length: count }, () => document.createElement('i'))
  parent?.append(...items)
  return items
}

function smokeBurst(parent: HTMLElement | undefined): Animation[] {
  const unit = Math.min(Math.max(window.innerWidth * 0.17, 110), 230)
  return particles(parent, BURST.length).map((el, i) => {
    const [x, y, size] = BURST[i]!
    el.style.cssText = `width:${unit}px;height:${unit}px;left:${-unit / 2}px;top:${-unit / 2}px`
    const delay = i * 14
    return el.animate(
      [
        { opacity: 1, transform: 'scale(0.05)', easing: 'cubic-bezier(0.15, 0.7, 0.4, 1)' },
        {
          opacity: 0.8,
          transform: `translate(${x * unit}px, ${y * unit}px) scale(${size})`,
          offset: 0.4,
        },
        {
          opacity: 0,
          transform: `translate(${x * unit * 1.15}px, ${y * unit * 1.25}px) scale(${size * 1.2})`,
        },
      ],
      { duration: SMOKE_MS - delay, delay },
    )
  })
}

function sparkBurst(parent: HTMLElement | undefined): Animation[] {
  return particles(parent, SPARKS).map((el) => {
    // Из-под колеса искры летят назад веером, от земли почти до крыши.
    const angle = 185 + Math.random() * 50
    const reach = 100 + Math.random() * 160
    return el.animate(
      [
        { opacity: 1, transform: `rotate(${angle}deg) translateX(0) scaleX(1)` },
        { opacity: 0, transform: `rotate(${angle - 12}deg) translateX(${reach}px) scaleX(0.3)` },
      ],
      {
        duration: 220 + Math.random() * 200,
        delay: LAUNCH_MS * WINDUP + Math.random() * 80,
        easing: 'cubic-bezier(0.1, 0.6, 0.5, 1)',
      },
    )
  })
}

function launch(splash: HTMLElement): Animation[] {
  const find = (selector: string) => [...splash.querySelectorAll<HTMLElement>(selector)]
  const animate = (
    selector: string,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions = {},
  ) =>
    find(selector).map((el) =>
      el.animate(keyframes, { duration: LAUNCH_MS, fill: 'forwards', ...options }),
    )

  const car = find('.car')[0]?.getBoundingClientRect()
  const width = car?.width ?? 0
  // Запас в две ширины машины: за ней тянутся линии скорости.
  const distance = window.innerWidth - (car?.left ?? 0) + width
  const rollback = width * 0.06
  const dash = { offset: WINDUP, easing: ACCELERATE }

  return [
    ...animate('.car', [
      { transform: 'translateX(0)', easing: 'ease-out' },
      { transform: `translateX(${-rollback}px)`, ...dash },
      { transform: `translateX(${distance}px)` },
    ]),
    // След начинается там, куда машина откатилась, и растет вровень с задним колесом.
    ...animate('.skid', [
      { transform: `translateX(${-rollback}px) scaleX(0)` },
      { transform: `translateX(${-rollback}px) scaleX(0)`, ...dash },
      {
        transform: `translateX(${-rollback}px) scaleX(${(distance + rollback) / window.innerWidth})`,
      },
    ]),
    ...animate('.backdrop', [{ transform: 'translateX(calc(100vw + 40vw))' }], {
      delay: LAUNCH_MS * WINDUP,
      duration: REVEAL_MS,
      easing: 'cubic-bezier(0.4, 0, 0.7, 0.8)',
    }),
    ...animate('.chassis', [
      { transform: 'rotate(0deg)', easing: 'ease-out' },
      { transform: 'translateY(4px) rotate(0.5deg)', offset: WINDUP, easing: 'ease-out' },
      { transform: 'rotate(-11deg)', offset: 0.5, easing: 'ease-in-out' },
      { transform: 'rotate(-3deg)' },
    ]),
    ...animate('.wheel.front', [{ transform: 'rotate(1440deg)' }], { easing: ACCELERATE }),
    ...animate('.spokes.front', [
      { opacity: 0, offset: 0.4 },
      { opacity: 1, offset: 0.6 },
      { opacity: 1 },
    ]),
    ...animate('.brake', [{ opacity: 0 }], { duration: 80, delay: LAUNCH_MS * WINDUP }),
    ...animate('.beam', [{ opacity: 1 }], { duration: 120, delay: LAUNCH_MS * WINDUP }),
    ...animate('.lines i', [
      { transform: 'scaleX(0)', opacity: 1, offset: 0.35 },
      { transform: 'scaleX(1)', opacity: 1, offset: 0.65 },
      { transform: 'scaleX(1)', opacity: 0 },
    ]),
    ...animate('.label', [{ opacity: 0 }], { duration: 120 }),
    ...animate('.smoke.idle', [{ opacity: 0 }], { duration: SMOKE_MS, easing: 'ease-in' }),
    ...animate('.skid', [{ opacity: 0 }], { easing: 'ease-in' }),
    ...smokeBurst(find('.smoke.burst')[0]),
    ...sparkBurst(find('.sparks')[0]),
  ]
}

// Машина срывается с места и утягивает за собой фон заставки, открывая приложение.
export async function leaveSplash(): Promise<void> {
  const splash = document.getElementById('app-splash')
  if (!splash) return
  // Приложение уже готово: заставка не должна перехватывать нажатия, пока уезжает.
  splash.style.pointerEvents = 'none'

  // Сбой анимации не должен оставить заставку поверх рабочего приложения.
  try {
    const animations = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? [splash.animate({ opacity: 0 }, { duration: 240, fill: 'forwards' })]
      : launch(splash)
    await Promise.allSettled(animations.map((a) => a.finished))
  } finally {
    splash.remove()
  }
}
