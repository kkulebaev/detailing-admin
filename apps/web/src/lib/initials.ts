export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean)
  const letters = parts.length >= 2 ? [parts[0][0], parts[1][0]] : [name.slice(0, 2)]
  return letters.join('').toUpperCase()
}
