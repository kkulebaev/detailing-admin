import 'vue'

declare module 'vue' {
  // Обертки над reka-ui без своего корня (контент в портале) не дают tsrs вывести
  // атрибуты, которые проходят на элемент через $attrs. Здесь — то, что пробрасывается
  // так намеренно.
  interface ComponentCustomProps {
    onClick?: unknown
    // На компонентах `data-slot` приходит в проверку как `dataSlot`.
    [dataAttribute: `data${Capitalize<string>}`]: unknown
  }
}
