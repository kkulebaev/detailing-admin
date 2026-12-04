CREATE TABLE "team_chat_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"claimed_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "team_chat_messages_created_at_idx" ON "team_chat_messages" USING btree ("created_at");