ALTER TABLE "content"."spot_check_tallies" ADD COLUMN "recent" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "content"."spot_check_tallies" ADD COLUMN "last_healthy_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "content"."spot_check_tallies" DROP COLUMN "window_passed";--> statement-breakpoint
ALTER TABLE "content"."spot_check_tallies" DROP COLUMN "window_failed";