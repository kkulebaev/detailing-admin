// Вход для Hono CLI (`apps/api/scripts/hono.sh`): CLI ищет приложение в
// src/index.ts. Прод и `pnpm dev` стартуют с main.ts. Без initDb() все роуты на Postgres
// отвечали бы 503; Sheets не проверяется, ключей у CLI нет.
import { initDb } from './boot.js'
import { createApp } from './server.js'

await initDb()

export default createApp()
