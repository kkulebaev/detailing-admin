// Маска разделителя тысяч с сохранением каретки для числовых текстовых полей.
//
// Повторное наложение маски с пробелами-разделителями обычно отбрасывает каретку в
// конец строки, так что удаление или вставка цифры в середине числа заставляет ее
// прыгать. `maskThousands` заново вычисляет позицию каретки по числу цифр
// слева от нее, удерживая ее на той же границе между цифрами при переформатировании.

export function groupThousands(digits: string): string {
  if (!digits) return ''
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

interface MaskedNumber {
  value: string
  caret: number
}

export function maskThousands(
  rawValue: string,
  caretPos: number,
  max = Number.POSITIVE_INFINITY,
): MaskedNumber {
  const digitsBeforeCaret = rawValue.slice(0, Math.max(0, caretPos)).replace(/\D/g, '').length
  let digits = rawValue.replace(/\D/g, '')
  // Лишняя цифра не вводится, а не превращает число в предел: так видно, что поле полное.
  while (Number(digits) > max) digits = digits.slice(0, -1)
  const value = groupThousands(digits)

  // Ставим каретку сразу после того же числа цифр, за которым она стояла раньше.
  const anchor = Math.min(digitsBeforeCaret, digits.length)
  if (anchor === 0) return { value, caret: 0 }
  let seen = 0
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code >= 48 && code <= 57) {
      seen += 1
      if (seen === anchor) return { value, caret: i + 1 }
    }
  }
  return { value, caret: value.length }
}
