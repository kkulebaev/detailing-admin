DROP INDEX "client_cars_client_id_idx";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "services_section_id_name_uq" ON "services" USING btree ("section_id","name");