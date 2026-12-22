import { afterEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page } from 'vitest/browser'
import { defineComponent, h, ref } from 'vue'
import PendingLabel from '@/components/PendingLabel.vue'
import { Button } from '@/components/ui/button'

enableAutoUnmount(afterEach)

describe('PendingLabel', () => {
  it('меняет подпись, не меняя ширину кнопки', async () => {
    const pending = ref(false)
    const Probe = defineComponent(
      () => () =>
        h(Button, () =>
          h(
            PendingLabel,
            { pending: pending.value },
            { default: () => 'Сохранить', pending: () => 'Сохраняем изменения…' },
          ),
        ),
    )
    mount(Probe, { attachTo: document.body })
    const idle = page.getByRole('button', { name: 'Сохранить', exact: true })
    const width = idle.element().getBoundingClientRect().width

    pending.value = true
    await expect.element(idle).toBeVisible()

    const busy = page.getByRole('button', { name: 'Сохраняем изменения…', exact: true })
    await expect.element(busy).toBeVisible()
    expect(busy.element().getBoundingClientRect().width).toBe(width)
  })
})
