DROP INDEX "system"."outbox_unrelayed_idx";--> statement-breakpoint
-- Rows already waiting keep the old ordering: one key per context.
ALTER TABLE "system"."outbox" ADD COLUMN "order_key" text;--> statement-breakpoint
UPDATE "system"."outbox" SET "order_key" = "context";--> statement-breakpoint
ALTER TABLE "system"."outbox" ALTER COLUMN "order_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "system"."outbox" ADD COLUMN "next_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "system"."outbox" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "system"."outbox" ADD COLUMN "parked_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "outbox_pending_by_key_idx" ON "system"."outbox" USING btree ("order_key","id") WHERE relayed_at is null and parked_at is null;--> statement-breakpoint
CREATE INDEX "outbox_unrelayed_idx" ON "system"."outbox" USING btree ("id") WHERE relayed_at is null and parked_at is null;