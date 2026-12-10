import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import CommandHarness from './fixtures/CommandHarness.vue'

const ITEMS = [
  { value: 1, label: 'Демонтаж пленки', keywords: ['Оклейка'] },
  { value: 2, label: 'Полная полировка кузова', keywords: ['Полировка', 'абразивная'] },
  { value: 3, label: 'Комплексная химчистка интерьера' },
]

async function search(query: string) {
  const wrapper = mount(CommandHarness, { props: { items: ITEMS }, attachTo: document.body })
  await wrapper.vm.$nextTick()
  await new Promise((r) => setTimeout(r, 0))
  const input = wrapper.find('[data-slot="command-input"]')
  ;(input.element as HTMLInputElement).value = query
  await input.trigger('input')
  await wrapper.vm.$nextTick()
  const labels = wrapper.findAll('[data-slot="command-item"]').map((n) => n.text().trim())
  wrapper.unmount()
  return labels
}

describe('CommandItem — keywords', () => {
  it('находит пункт по ключевому слову, которого нет в тексте', async () => {
    expect(await search('абразив')).toEqual(['Полная полировка кузова'])
  })

  it('по-прежнему ищет по тексту пункта', async () => {
    expect(await search('химчистка')).toEqual(['Комплексная химчистка интерьера'])
  })
})
