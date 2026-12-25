-- 0042 проставила всем старым строкам время самой миграции. Настоящее время последней
-- правки знает журнал, а у записей старше журнала остается только дата создания.
UPDATE "bookings" b
SET "updated_at" = coalesce(
  (SELECT max(a."at") FROM "audit_log" a WHERE a."entity" = 'booking' AND a."entity_id" = b."id"::text),
  b."created_at"
);
