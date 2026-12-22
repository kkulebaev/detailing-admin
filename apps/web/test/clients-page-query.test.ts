import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { page, userEvent } from 'vitest/browser'
import type { ComputedRef } from 'vue'
import type { Router } from 'vue-router'
import type { GetApiClientsParams } from '@/lib/clients-api'
import { blankRoute, createTestRouter } from './helpers/router'

const state = await vi.hoisted(async () => {
  const { ref } = await import('vue')
  return {
    params: null as ComputedRef<GetApiClientsParams> | null,
    total: ref(1),
    isPlaceholderData: ref(false),
    prefetch: vi.fn(),
  }
})

vi.mock('@/lib/queries', async () => {
  const { computed, ref } = await vi.importActual<typeof import('vue')>('vue')
  return {
    useClientsQuery: (params: ComputedRef<GetApiClientsParams>) => {
      state.params = params
      return {
        data: computed(() => ({
          ok: true,
          clients: [
            {
              id: 'c1',
              name: 'Иван',
              phone: '+79160000001',
              createdAt: '2026-01-01T00:00:00.000Z',
              cars: [],
            },
          ],
          total: state.total.value,
        })),
        error: ref(null),
        asyncStatus: ref('idle'),
        isPlaceholderData: computed(() => state.isPlaceholderData.value),
      }
    },
    useInvalidateClients: () => vi.fn(),
    usePrefetchClientDetail: () => state.prefetch,
    useClientDetailQuery: () => ({
      data: ref(undefined),
      error: ref(null),
      asyncStatus: ref('loading'),
      refetch: vi.fn(),
    }),
  }
})

import ClientsPage from '@/components/ClientsPage.vue'

async function mountAt(path: string): Promise<Router> {
  const router = await createTestRouter(path, {
    routes: [blankRoute('/clients', 'clients'), blankRoute('/clients/:id', 'client-detail')],
  })
  mount(ClientsPage, {
    attachTo: document.body,
    global: { plugins: [router], stubs: { ClientFormDialog: true } },
  })
  return router
}

const params = () => state.params!.value
const searchBox = () => page.getByRole('searchbox')

enableAutoUnmount(afterEach)

describe('ClientsPage — фильтры в адресе', () => {
  beforeEach(() => {
    state.total.value = 1
  })

  it('открывает поиск, сортировку и страницу из адреса', async () => {
    state.total.value = 120
    await mountAt(`/clients?q=${encodeURIComponent('иван')}&sort=phone&dir=desc&page=2`)

    expect(params()).toMatchObject({ q: 'иван', sort: 'phone', dir: 'desc', offset: 50 })
    await expect.element(searchBox()).toHaveValue('иван')
  })

  it('карточка уносит фильтры в свой адрес и возвращает их при закрытии', async () => {
    const router = await mountAt('/clients?q=a&sort=phone')

    await page.getByRole('button', { name: 'Открыть карточку клиента Иван' }).click()
    await expect.poll(() => router.currentRoute.value.fullPath).toBe('/clients/c1?q=a&sort=phone')

    await userEvent.keyboard('{Escape}')
    await expect.poll(() => router.currentRoute.value.fullPath).toBe('/clients?q=a&sort=phone')
    await expect.element(searchBox()).toHaveValue('a')
  })

  it('карточка из прямой ссылки при закрытии оставляет фильтры списка', async () => {
    const router = await mountAt('/clients/c1?q=a&sort=phone')
    await expect.element(page.getByRole('dialog')).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    await expect.poll(() => router.currentRoute.value.fullPath).toBe('/clients?q=a&sort=phone')
    expect(params()).toMatchObject({ q: 'a', sort: 'phone' })
    await expect.element(searchBox()).toHaveValue('a')
  })

  it('страница за концом списка сменяется последней', async () => {
    state.total.value = 60
    const router = await mountAt('/clients?page=9')

    await expect.poll(() => params().offset).toBe(50)
    await expect.poll(() => router.currentRoute.value.query.page).toBe('2')
  })
})

describe('ClientsPage — строка таблицы', () => {
  it('открывает карточку пробелом, и Vue не ругается на два обработчика клавиш', async () => {
    // На узком экране вместо таблицы карточки.
    await page.viewport(1280, 800)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const router = await mountAt('/clients')
    const row = page.getByRole('button', { name: 'Открыть карточку клиента Иван' })
    await expect.element(row).toBeVisible()
    expect(row.element().tagName).toBe('TR')
    const warnings = warn.mock.calls.flat().join(' ')
    warn.mockRestore()
    expect(warnings).not.toContain('Invalid prop')

    row.element().focus()
    await userEvent.keyboard(' ')

    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/clients/c1'))
  })
})

describe('ClientsPage — ожидание', () => {
  afterEach(() => {
    state.isPlaceholderData.value = false
  })

  it('приглушает прошлые строки, пока грузится новый список', async () => {
    await page.viewport(1280, 800)
    await mountAt('/clients')
    const progress = page.getByRole('progressbar', { name: 'Обновление данных' })
    await expect.element(progress).not.toBeInTheDocument()

    state.isPlaceholderData.value = true
    await expect.element(progress).toBeInTheDocument()
    await expect.element(page.getByRole('rowgroup').last()).toHaveAttribute('aria-busy', 'true')

    state.isPlaceholderData.value = false
    await expect.element(page.getByRole('rowgroup').last()).toHaveAttribute('aria-busy', 'false')
    await expect.element(progress).not.toBeInTheDocument()
  })

  it('карточка показывает имя и телефон из списка, не дожидаясь ответа', async () => {
    await page.viewport(1280, 800)
    await mountAt('/clients/c1')

    const dialog = page.getByRole('dialog', { name: 'Иван' })
    await expect.element(dialog).toBeVisible()
    await expect.element(dialog.getByRole('button', { name: /Скопировать телефон/ })).toBeVisible()
    await expect.element(dialog.getByText('Нет машин')).toBeVisible()
  })

  it('загружает карточку заранее, когда курсор задержался на строке', async () => {
    await page.viewport(1280, 800)
    state.prefetch.mockClear()
    await mountAt('/clients')

    await page.getByRole('button', { name: 'Открыть карточку клиента Иван' }).hover()

    await expect.poll(() => state.prefetch.mock.calls).toEqual([['c1']])
  })
})

describe('ClientsPage — клавиатура на клиенте', () => {
  it.each([
    ['в таблице', 1280],
    ['в карточках', 400],
  ])('открывает карточку клиента и не закрывает ее тем же нажатием (%s)', async (_, width) => {
    await page.viewport(width, 800)
    const router = await mountAt('/clients')
    const row = page.getByRole('button', { name: 'Открыть карточку клиента Иван' })
    await expect.element(row).toBeVisible()

    row.element().focus()
    await userEvent.keyboard('{Enter}')

    await expect.element(page.getByRole('dialog')).toBeVisible()
    expect(router.currentRoute.value.path).toBe('/clients/c1')
  })

  it.each([
    ['Enter', '{Enter}'],
    ['пробел', ' '],
  ])('%s на кнопке внутри строки нажимает кнопку, а карточку не открывает', async (_, key) => {
    await page.viewport(1280, 800)
    const router = await mountAt('/clients')
    const edit = page.getByRole('button', { name: 'Редактировать клиента Иван' })
    await expect.element(edit).toBeVisible()

    edit.element().focus()
    await userEvent.keyboard(key)

    await vi.waitFor(() =>
      expect(document.querySelector('client-form-dialog-stub')?.getAttribute('open')).toBe('true'),
    )
    expect(router.currentRoute.value.path).toBe('/clients')
  })
})
