ALTER TABLE "masters" DROP CONSTRAINT "masters_user_id_unique";--> statement-breakpoint
ALTER TABLE "masters" DROP CONSTRAINT "masters_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "masters" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "masters" ADD CONSTRAINT "masters_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "masters_user_id_active_uq" ON "masters" USING btree ("user_id") WHERE "masters"."archived" = false;