import { posthog, type PostHogConfig } from 'posthog-js/dist/module.slim.no-external'
import { AnalyticsExtensions } from 'posthog-js/dist/extension-bundles'

// Отдельный файл со статическими импортами: из динамического import() сборщик не выкидывает
// остальные расширения набора, а они тяжелее самого SDK.
export const extensionClasses: NonNullable<PostHogConfig['extensionClasses']> = {
  autocapture: AnalyticsExtensions.autocapture,
}
export { posthog }
