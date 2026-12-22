import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// Два разных порта: dev-сервер Vite (фронтенд) на 5173, API (apps/api) на 3000.
// Браузер обращается к 5173, а Vite пересылает /api/* на 3000 — не объединяйте их,
// иначе прокси зациклится сам на себя.
const DEV_SERVER_PORT = 5173
const DEFAULT_API_PROXY_TARGET = 'http://localhost:3000'

const SPLASH_HREF = '/splash.css'

// Cloudflare заменяет no-cache у статики на max-age=14400, и после деплоя браузер часами
// накладывал бы старые стили на новую разметку заставки. Файлы из public Vite не хеширует.
function versionSplashCss(): Plugin {
  return {
    name: 'version-splash-css',
    transformIndexHtml(html) {
      const css = readFileSync(path.resolve(import.meta.dirname, 'public/splash.css'))
      const hash = createHash('sha256').update(css).digest('hex').slice(0, 8)
      const link = `href="${SPLASH_HREF}"`
      if (!html.includes(link)) throw new Error(`index.html has no ${link}`)
      return html.replace(link, `href="${SPLASH_HREF}?v=${hash}"`)
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Dev-сервер: по умолчанию локальный API; можно переопределить, чтобы /api-прокси
  // смотрел на удаленный бэкенд (например, VITE_API_PROXY_TARGET=https://…railway.app),
  // не трогая клиент.
  const devProxyTarget = env.VITE_API_PROXY_TARGET || DEFAULT_API_PROXY_TARGET
  if (devProxyTarget !== DEFAULT_API_PROXY_TARGET) {
    console.log(`[vite] dev /api proxy → ${devProxyTarget}`)
  }

  return {
    plugins: [vue(), tailwindcss(), versionSplashCss()],
    server: {
      port: DEV_SERVER_PORT,
      proxy: {
        '/api': {
          target: devProxyTarget,
          changeOrigin: true,
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, './src'),
        '@detailing-admin/shared': path.resolve(
          import.meta.dirname,
          '../../packages/shared/src/index.ts',
        ),
      },
    },
  }
})
