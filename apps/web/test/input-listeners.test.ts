import { afterEach, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { h, mergeProps } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'

import { Input } from '@/components/ui/input'

enableAutoUnmount(afterEach)

it('вызывает оба обработчика input, когда их объединил родитель, и не предупреждает о типе', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const fromField = vi.fn()
  const fromForm = vi.fn()
  mount(
    {
      render: () => h(Input, mergeProps({ onInput: fromField }, { onInput: fromForm })),
    },
    { attachTo: document.body },
  )

  await userEvent.type(page.getByRole('textbox'), 'а')

  expect(fromField).toHaveBeenCalledOnce()
  expect(fromForm).toHaveBeenCalledOnce()
  expect(warn).not.toHaveBeenCalled()
  warn.mockRestore()
})
