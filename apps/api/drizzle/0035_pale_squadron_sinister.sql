CREATE TABLE "team_chat" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"chat_id" varchar(64) NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"linked_at" timestamp DEFAULT now() NOT NULL,
	"linked_by_name" text NOT NULL,
	CONSTRAINT "team_chat_singleton" CHECK ("team_chat"."id")
);
--> statement-breakpoint
CREATE TABLE "team_chat_link_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "team_chat_link_tokens" ADD CONSTRAINT "team_chat_link_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;