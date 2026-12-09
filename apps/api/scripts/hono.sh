#!/usr/bin/env bash
# Обертка над Hono CLI: проверяет API без запуска сервера (см. CLAUDE.md, раздел Hono CLI).
set -euo pipefail
cd "$(dirname "$0")/.."

# CLI собирает приложение esbuild'ом в ESM-бандл, а эти CJS-пакеты делают require()
# встроенных модулей Node (child_process, os, tty) — в бандле это падает. Внешними они
# грузятся из node_modules как есть. У diff флага -e нет, поэтому он здесь не работает.
case "${1:-}" in
  routes | request | batch | browse | snapshot | benchmark | ssg)
    external=(-e googleapis -e pino -e web-push)
    ;;
  *) external=() ;;
esac

# env.ts падает без этих переменных, а настоящие ключи Sheets и Telegram CLI не нужны:
# заглушки, как в e2e. initDb() применяет миграции к DATABASE_URL, как и `pnpm dev`.
export SPREADSHEET_ID=hono-cli
export GOOGLE_SERVICE_ACCOUNT_JSON_B64=aG9uby1jbGk=
export TELEGRAM_BOT_TOKEN=hono-cli
export JWT_SECRET=hono-cli-jwt-secret-at-least-32-chars
export DATABASE_URL="${DATABASE_URL:-postgres://detailing:detailing@localhost:5432/detailing}"
# pino пишет в stdout и ломал бы JSON-вывод CLI; error оставлен, чтобы видеть сбой БД.
export LOG_LEVEL=error
unset SENTRY_DSN VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT TELEGRAM_POLLING

exec node_modules/.bin/hono "$@" "${external[@]}"
