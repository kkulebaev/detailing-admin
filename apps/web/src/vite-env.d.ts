/// <reference types="vite/client" />

interface Window {
  pulse?: { track(name: string, props?: Record<string, string>): void }
}

interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN?: string
  readonly VITE_PULSE_SITES?: string
  readonly VITE_COMMIT_SHA?: string
  readonly VITE_BUILT_AT?: string
}
