ALTER TABLE "content"."problem_reports" ADD COLUMN "reporter_brand" text NOT NULL;--> statement-breakpoint
ALTER TABLE "content"."problem_reports" ADD COLUMN "reporter_account_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "content"."problem_reports" ADD COLUMN "reporter_child_id" text;--> statement-breakpoint
ALTER TABLE "content"."problem_reports" ADD COLUMN "served_in" text NOT NULL;--> statement-breakpoint
ALTER TABLE "content"."problem_reports" ADD COLUMN "client_report_id" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "problem_reports_client_id_uq" ON "content"."problem_reports" USING btree ("reporter_account_id","client_report_id");--> statement-breakpoint
CREATE UNIQUE INDEX "problem_reports_open_per_account_uq" ON "content"."problem_reports" USING btree ("question_id","question_version","reporter_account_id") WHERE "content"."problem_reports"."status" = 'open';--> statement-breakpoint
ALTER TABLE "content"."problem_reports" DROP COLUMN "reporter_id";