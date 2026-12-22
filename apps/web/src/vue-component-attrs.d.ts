import 'vue'

declare module 'vue' {
  interface ComponentCustomProps {
    // reka-ui компоненты (Primitive, ListboxGroup, TooltipContent…) рендерят элемент и
    // пропускают на него атрибуты, но в своих типах их не объявляют. `unknown`, а не тип
    // из HTMLAttributes: иначе пересечение ломает props вроде `id: string | null`.
    hidden?: unknown
    id?: unknown
    role?: unknown
    tabindex?: unknown
    onClick?: unknown
    onPointerenter?: unknown
    onPointerleave?: unknown
    // На компонентах `data-slot` приходит в проверку как `dataSlot`.
    [dataAttribute: `data${Capitalize<string>}`]: unknown
  }
}
