import { describe, expect, it, vi } from 'vitest'
import { useDeleteConfirm } from '@/composables/use-delete-confirm'

function setup(remove: (id: number) => Promise<string | null>) {
  const refresh = vi.fn(() => Promise.resolve())
  const d = useDeleteConfirm<number>({
    remove,
    refresh,
    failure: (id) => `Не удалось удалить ${id}`,
  })
  return { d, refresh }
}

describe('useDeleteConfirm', () => {
  it('ask открывает диалог и сбрасывает прежнюю ошибку', () => {
    const { d } = setup(() => Promise.resolve(null))
    d.error.value = 'старая'
    d.ask(7)
    expect(d.open.value).toBe(true)
    expect(d.target.value).toBe(7)
    expect(d.error.value).toBeNull()
  })

  it('после удаления закрывает диалог и обновляет данные', async () => {
    const { d, refresh } = setup(() => Promise.resolve(null))
    d.ask(1)
    await d.confirm()
    expect(d.open.value).toBe(false)
    expect(refresh).toHaveBeenCalledOnce()
    expect(d.deleting.value).toBe(false)
  })

  it('с текстом ошибки оставляет диалог открытым и не обновляет данные', async () => {
    const { d, refresh } = setup(() => Promise.resolve('Сначала удалите услуги'))
    d.ask(1)
    await d.confirm()
    expect(d.open.value).toBe(true)
    expect(d.error.value).toBe('Сначала удалите услуги')
    expect(refresh).not.toHaveBeenCalled()
  })

  it('при исключении показывает запасной текст для цели', async () => {
    const { d } = setup(() => Promise.reject(new Error('network')))
    d.ask(3)
    await d.confirm()
    expect(d.error.value).toBe('Не удалось удалить 3')
    expect(d.deleting.value).toBe(false)
  })

  it('игнорирует повторное подтверждение, пока идет удаление', async () => {
    const remove = vi.fn(() => Promise.resolve(null))
    const { d } = setup(remove)
    d.ask(1)
    const first = d.confirm()
    await d.confirm()
    await first
    expect(remove).toHaveBeenCalledOnce()
  })
})
