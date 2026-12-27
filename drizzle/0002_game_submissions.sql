CREATE TABLE "game_submission" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"repo_full_name" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"message" text,
	"game_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_submission" ADD CONSTRAINT "game_submission_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_submission" ADD CONSTRAINT "game_submission_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "game_submission_user_idx" ON "game_submission" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "game_submission_repo_idx" ON "game_submission" USING btree ("repo_full_name");--> statement-breakpoint
CREATE INDEX "game_submission_game_idx" ON "game_submission" USING btree ("game_id");