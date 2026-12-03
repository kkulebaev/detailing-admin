type Issue = { path: ReadonlyArray<PropertyKey>; message: string }

// Ключ — полный путь, чтобы ошибка строки вроде `cars.0.plate` попала к своему полю.
export function fieldErrorsByPath(issues: ReadonlyArray<Issue>): Record<string, string> {
  const mapped: Record<string, string> = {}
  for (const i of issues) {
    const key = i.path.join('.') || '_'
    mapped[key] = i.message
  }
  return mapped
}

// Под полем показываем первую причину: следующие обычно уточняют ту же ошибку.
export function fieldErrorsByField(issues: ReadonlyArray<Issue>): Record<string, string> {
  const mapped: Record<string, string> = {}
  for (const i of issues) {
    const key = String(i.path[0] ?? '_')
    if (!(key in mapped)) mapped[key] = i.message
  }
  return mapped
}
