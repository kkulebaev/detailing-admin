const WIDTHS = ['w-3/4', 'w-1/2', 'w-5/6', 'w-2/3', 'w-3/5']

// Одинаковые полосы читаются как сломанная таблица. Ширина зависит от номера, а не
// случайна: при перерисовке полосы не должны прыгать.
export function boneWidth(index: number): string {
  return WIDTHS[index % WIDTHS.length]!
}
