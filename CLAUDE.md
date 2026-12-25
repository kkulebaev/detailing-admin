# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Mobile-first admin panel for a detailing shop (UI brand «Dazzle Detailing»). The core flow is the booking form: one submission → one row appended to a Google Sheet (tab `Запись 2026`). **Sheets is the source of truth for new bookings.** Everything else (clients and cars, pricelist, masters, salaries, schedule, notifications, analytics, a `bookings` mirror) lives in Postgres. Roles: `admin` (everything), `booker` (employee who may also create/edit/delete bookings), `employee`.

The `bookings` table is stage 1 of migrating off Sheets: every new booking is dual-written to Postgres best-effort after the Sheets append. Edits, deletes and readiness changes made in the app touch **only** Postgres — a known drift until cutover.

UI, errors, enum values and sheet headers are Russian; phones are `+7` only; money is whole rubles (`integer`), durations are integer minutes.

## Commands

Node 26+, pnpm 12+. From repo root:

```bash
pnpm dev          # web (5173) + api (3000); Vite proxies /api to localhost:3000
pnpm build        # tsrs + vite (web), tsdown (api)
pnpm test         # vitest in all packages
pnpm typecheck    # tsrs --noEmit (a bare `tsrs -p tsconfig.json` in apps/web checks nothing — root tsconfig only has references)
pnpm lint         # oxlint (+ oxlint-plugin-vize for templates), whole workspace
pnpm fmt          # oxfmt rewrite (fmt:check only reports)
pnpm deadcode     # fallow: unused files/exports/deps, cycles
pnpm health       # fallow: fails below score 85
pnpm dupes        # fallow: fails above 2% duplication
pnpm test:e2e     # Playwright; needs `docker compose up -d postgres`
```

Single test: `pnpm --filter @detailing-admin/<api|web|shared> exec vitest run path/to/file.test.ts`

Web tests run in Vitest Browser Mode (Chromium). Once after install: `pnpm --filter @detailing-admin/web exec playwright install --only-shell chromium`.

**There is no CI — the lefthook pre-commit hook is the gate.** It runs lint, fmt:check, typecheck, test, deadcode, health and dupes in parallel over the whole workspace whenever a `.ts`/`.vue` file is staged (fallow checks also on `.js/.css/.json/.jsonc`).

API package (`pnpm --filter @detailing-admin/api <script>`): `db:generate` (after editing `src/db/schema.ts`), `db:migrate`, `db:studio`, `db:sync-prod` (wipes local DB, needs `PROD_DATABASE_URL` in `apps/api/.env.prod`), `db:backup`, `seed:*`, `backfill:*`, `user:create --login <l> --role admin|booker|employee`, `user:set-role`, `user:reset-password`. Accounts exist only via `user:create` (see `apps/api/AUTH.md`).

Local env: copy `apps/api/.env.example` → `apps/api/.env`. Required: `GOOGLE_SERVICE_ACCOUNT_JSON_B64`, `TELEGRAM_BOT_TOKEN`, `JWT_SECRET` (≥32 chars) — `env.ts` throws at import otherwise. VAPID keys are all-three-or-none. Never set `TELEGRAM_POLLING=true` locally with the prod bot token (it would steal `/start` updates from prod). The API applies migrations on boot.

### Hono CLI

Check API changes without a server: `apps/api/scripts/hono.sh routes`, `… request /healthz`, `… batch -` (JSONL on stdin, cookies carry between steps). It loads `apps/api/src/index.ts` (`initDb()` + `createApp()`) with stub env, so Postgres routes need `docker compose up -d postgres` (migrations get applied, as with `pnpm dev`); Sheets is not configured, so `POST /api/bookings` cannot succeed. Authorized steps need a local account from `user:create` and a `/api/auth/login` step first. `hono diff` does not work here: it has no `-e`, and `googleapis`/`pino`/`web-push` must stay external.

### API contract → web client

After changing any route, request or response schema:

```bash
pnpm --filter @detailing-admin/api gen:openapi   # writes apps/web/openapi.json
pnpm --filter @detailing-admin/web gen:client    # orval → apps/web/src/lib/generated/ (never hand-edit)
```

A stale client still type-checks (the generated `unwrap()` casts); only `apps/api/test/openapi-drift.test.ts` catches it.

## Architecture

pnpm workspace:

- **`packages/shared`** — Zod schemas forming the wire contract of every route, plus role predicates (`canCreateBookings`, `canEditBookings`, `canSeeAmounts`), helpers (`normalizePhone`, dates, `toCsv`), `bookingToRow`, `EXPECTED_HEADERS`, the `ApiResult` union. No build step: apps import the `.ts` sources via path aliases.
- **`apps/api`** — Hono + `@hono/zod-openapi` on Node. Sheets via `googleapis` (`sheets.ts`), Postgres via Drizzle + postgres-js (`src/db/`, one module per domain), Telegram and Web Push in `src/notifications/`. Routes in `src/routes/`, guards wired in `src/server.ts`.
- **`apps/web`** — Vue 3 + Vite + Tailwind v4 + shadcn-vue (vendored in `src/components/ui/`) + vue-router + Pinia/Pinia Colada. `src/lib/*-api.ts` wrap the orval client. Routes and `meta.roles` in `src/router.ts`. Prod is served by nginx (`apps/web/nginx/`), which proxies `/api` to the API (`VITE_API_PROXY_TARGET` is required there at container start). Requests stay relative so the auth cookie is first-party.

Deploy: Railway (`detailing-api`, `detailing-web`, Postgres), single API instance.

### Auth

Stateless HS256 JWT in an httpOnly cookie (`apps/api/src/auth/`); `requireAuth` never touches Postgres. In `server.ts` everything under `/api` except `/api/auth` is admin-only, with exceptions: `GET /api/bookings*` (amounts hidden from `employee`), `GET /api/masters*`, `GET /api/schedule*`, `/api/me/*` (scoped to the caller's own master), `/api/notifications/*` (scoped to `sub`). `booker` additionally gets booking create/edit/delete/readiness, `GET /api/pricelist`, `GET /api/clients/lookup`. Booking audit endpoints are admin-only via `BOOKINGS_ADMIN_ONLY`. The role is a JWT claim, so `user:set-role` applies only after re-login. Because `GET /api/masters` is open to employees, anything pay-related (rates, work rules) lives in separate tables under `/api/salaries`.

### Adding an API route

Register the router in **both** `apps/api/src/server.ts` and `apps/api/scripts/gen-openapi.ts` (builds its own route tree without Sheets/DB), add its guard in `server.ts`, regenerate the client. Register static paths (`/export`) **before** `/{id}`. Shared response specs and error replies live in `apps/api/src/openapi.ts`. Catch only domain errors in handlers and rethrow the rest: `app.onError` (`handleUnexpectedError`) logs `request.error`, replies 500 and lets Sentry see the error. Plain `router.get` CSV exports are outside the OpenAPI doc; the web downloads them via `src/lib/download.ts`.

### Boot state and DB readiness (`apps/api/src/boot.ts`)

`init()` runs migrations, then checks the sheet's `A1:K1` against `EXPECTED_HEADERS` (byte-exact). It **never exits** — the listener always binds so Railway shows structured 503s instead of a crash loop. If boot state isn't `ok`, `/healthz` and `POST /api/bookings` return 503 before any validation or Sheets call, with no per-request log line (the single startup line is the signal); recovery needs a restart.

DB readiness (`isDbReady()`) is separate: one guard in `server.ts` returns 503 for everything under `/api` when it's false, except the routes in `WORKS_WITHOUT_DB` and `/api/auth` (checks for itself), so handlers don't check it. But **the booking `POST` must never depend on Postgres**. Its client/car upsert, `bookings` mirror insert and notifications run best-effort after a successful Sheets append; failures only log (`booking.db_mirror_failed`) and the request still returns 201.

### Sheets invariants

- Append via `values.append` to `'Запись 2026'!A1` with `USER_ENTERED` (not `RAW`): that makes column A a date, H a number and I/J/K pass data validation. Never write row 1.
- Single-day bookings write a bare `DD.MM.YYYY`; multi-day ranges get a leading apostrophe to force TEXT. `bookingSchema` collapses `dateFrom === dateTo` to single-day.
- Renaming a header (e.g. column K `Ответственный`) requires changing the sheet and `EXPECTED_HEADERS` (`packages/shared/src/sheet-row.ts`) together.
- Idempotency: the form sends a UUID per mount; the API keeps an in-memory 5-min map (`idempotency.ts`) of **only** `ok: true` results; `bookings.idempotencyKey` is UNIQUE with `onConflictDoNothing`.

### Domain notes that aren't obvious from one file

- Every booking mutation in `db/bookings.ts` takes an `AuditActor` and writes `audit_log` in the same transaction after `SELECT … FOR UPDATE`. Delete is physical; the full row goes into `audit_log.snapshot` for restore.
- Deleting a master archives it (`masters.archived`); `userId` is NOT NULL and stays linked, but its UNIQUE index and `findMasterByUserId` cover active masters only, so the account loses `/api/me` and can be relinked. There is no restore API.
- `work_hours.rateSnapshot` freezes the rate at insert; `payouts` are signed amounts (zero rejected).
- `/api/me` resolves the master from the session `sub`; request bodies never carry `masterId`. Employees edit their own hours only within `SELF_EDIT_WINDOW_DAYS` in `SHOP_TIMEZONE`, and change their schedule only through schedule requests (one `pending` per master).
- `master_schedule` stores only working days; `studio_hours` stores only open weekdays (0 = Monday).
- Notification events/recipients are pure functions in `apps/api/src/notifications/events.ts`; channel policy in `packages/shared/src/notifications.ts`. The studio team chat (one Telegram group, `team_chat`) has its own outbox `team_chat_messages`, sent strictly in order (`team-chat-outbox.ts`); the poller drops the link on `my_chat_member` left/kicked and follows `migrate_to_chat_id`, the sender does the same on 403 / 400. `apps/web/public/sw.js` exists only for push — no `fetch` handler or precache.
- pino redacts PII (`log.ts`), request bodies are never logged; Sentry (errors only) scrubs bodies and query strings on both sides.
- PostHog (`apps/web/src/lib/posthog.ts`, EU cloud) runs only when `VITE_POSTHOG_KEY` is set at web build time. Events go to `/relay` on our own domain, which nginx forwards (cookies stripped). `before_send` cuts query strings from every URL, including heatmap data where the URL is an object key; keep client data out of custom event props. Autocapture is on and unmasked by the owner's decision, so texts of clicked elements (client names included) do reach PostHog; input values do not. Web vitals (`$web_vitals`: LCP, INP, CLS, FCP) are captured, as are dead clicks and heatmaps (heatmaps also need the project setting in PostHog); their scripts are bundled in `posthog-sdk.ts` because the no-external SDK build never loads scripts itself. Session replay and feature flags are off on purpose.

### E2E

`pnpm test:e2e` starts the API and Vite on 3100/5174 (so `pnpm dev` can stay up). `apps/api/e2e/server.ts` recreates the `detailing_e2e` database, seeds logins `e2e-admin`/`e2e-booker`/`e2e-employee`, never reads `.env`, and replaces Sheets, Telegram and Web Push with in-memory fakes exposed via `GET /__e2e/state` and `POST /__e2e/telegram/update`.

## Conventions

- Imports: `verbatimModuleSyntax` — use `import type`; keep `.js` suffixes on relative/cross-package imports. `@` → `apps/web/src/`.
- Types are checked by **tsrs** (tsc drop-in); `.vue` via the Vize content mapper. `tsrs` and `vize` are pinned to exact versions older than a day, otherwise the Docker build's `minimumReleaseAge` rejects the lockfile.
- Drizzle uses `casing: 'snake_case'`: camelCase in `schema.ts`. Never hand-edit generated SQL in `apps/api/drizzle/`; commit migrations together with `drizzle/meta/*`.
- fallow: export a symbol only if another module imports it; suppressions need a reason (`// fallow-ignore-next-line unused-export -- <why>`). Before copying a block, look for the shared piece (`openapi.ts`, `FormDialogFooter`, `ConfirmDeleteDialog` + `useDeleteConfirm`, field components in `apps/web/src/components/`).
- List pages keep filters/sort/page in the URL via `useQueryParam`; reset the page with `watchFilters` (not a plain `watch`), clamp with `keepWithin(total)`. Pages render tables on wide screens and cards on narrow ones — keep both in sync.
- Tests live in `<package>/test/`. API tests mock `src/env.js`, `db/client.js` and Sheets (`_setClientForTest`, `_resetForTest`) — no real Sheets/DB/network calls. Narrow results with `assert(result.ok)`.
- Web component tests: reka-ui `Dialog` content is teleported, so query via `document`; mount with `attachTo: document.body` and use `page` locators. Locators match the whole string by default, so use a RegExp in `not.toBeInTheDocument()`. Stubs use render functions (no template compiler); share mock state with `vi.hoisted`.
- Mobile input: input masks skip `InputEvent.isComposing` (Android IME); the car autocomplete selects on `pointerup` and is not a `Popover` — see existing implementations before touching them.
- `apps/api/.seed/` and `apps/api/.backups/` hold PII and are gitignored — never commit from them.
- `TODO.md` is the backlog; mark shipped items `✅ Выполнено`.
