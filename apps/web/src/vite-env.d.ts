/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN?: string
  readonly VITE_POSTHOG_KEY?: string
  readonly VITE_COMMIT_SHA?: string
  readonly VITE_BUILT_AT?: string
}
