ALTER TABLE "content"."uploads" ADD COLUMN "render_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "content"."uploads" ADD COLUMN "render_failure_reason" text;--> statement-breakpoint
ALTER TABLE "content"."uploads" ADD COLUMN "render_failure_retryable" boolean;--> statement-breakpoint
ALTER TABLE "content"."uploads" ADD COLUMN "render_failure_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "content"."uploads" ADD COLUMN "render_retry_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "uploads_render_retry_due_idx" ON "content"."uploads" USING btree ("render_retry_at") WHERE not rendered and render_retry_at is not null;