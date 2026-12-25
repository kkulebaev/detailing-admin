import { posthog, type PostHogConfig } from 'posthog-js/dist/module.slim.no-external'
import { AnalyticsExtensions } from 'posthog-js/dist/extension-bundles'
// Сборка no-external не догружает скрипты сама, а без этого файла расширение молча не
// стартует. Вариант с attribution нужен настройкам SDK по умолчанию: другой он не примет.
import 'posthog-js/dist/web-vitals-with-attribution'
import 'posthog-js/dist/dead-clicks-autocapture'

// Отдельный файл со статическими импортами: из динамического import() сборщик не выкидывает
// остальные расширения набора, а они тяжелее самого SDK.
export const extensionClasses: NonNullable<PostHogConfig['extensionClasses']> = {
  autocapture: AnalyticsExtensions.autocapture,
  deadClicksAutocapture: AnalyticsExtensions.deadClicksAutocapture,
  heatmaps: AnalyticsExtensions.heatmaps,
  webVitalsAutocapture: AnalyticsExtensions.webVitalsAutocapture,
}
export { posthog }
