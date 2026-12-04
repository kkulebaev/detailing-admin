/** Открывает внешнюю ссылку (deep link Telegram), которую еще надо получить у API.
 * Окно открывается синхронно, прямо в обработчике тапа: после await Safari на iPhone
 * считает window.open всплывающим окном и блокирует его. getUrl вернул null — окно
 * закрывается (причину показывает вызывающий); исключение тоже закрывает окно. */
export async function openFetchedLink(getUrl: () => Promise<string | null>): Promise<void> {
  const win = window.open('', '_blank')
  let url: string | null
  try {
    url = await getUrl()
  } catch (err) {
    win?.close()
    throw err
  }
  if (url === null) {
    win?.close()
    return
  }
  if (win) {
    win.opener = null
    win.location.href = url
  } else {
    // Окно все-таки заблокировали: t.me в этой вкладке откроет приложение Telegram.
    window.location.href = url
  }
}
