CREATE TABLE "content"."ai_provider_holds" (
	"provider" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"message" text NOT NULL,
	"since" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."ai_provider_results" (
	"task_id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"kind" text NOT NULL,
	"route" jsonb NOT NULL,
	"mode" text NOT NULL,
	"request" jsonb,
	"batch_id" text,
	"batched_at" timestamp with time zone,
	"outcome" jsonb,
	"claimed_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "ai_provider_results_provider_idx" ON "content"."ai_provider_results" USING btree ("provider","finished_at");--> statement-breakpoint
CREATE INDEX "ai_provider_results_batch_idx" ON "content"."ai_provider_results" USING btree ("provider","batch_id");