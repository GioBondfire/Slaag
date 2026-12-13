DROP INDEX "content"."uploads_file_revision_uq";--> statement-breakpoint
ALTER TABLE "content"."uploads" ADD COLUMN "checksum" text NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "uploads_file_checksum_uq" ON "content"."uploads" USING btree ("source_file_id","checksum");--> statement-breakpoint
ALTER TABLE "content"."uploads" DROP COLUMN "file_revision";