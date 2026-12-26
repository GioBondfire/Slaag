-- The `customer` actor became `parent` and `child` (IDENTITY-CONTEXT.md I23). Only a problem report's
-- hold and its log line could name one. No production data exists; a child's report is recorded as the parent's.
UPDATE "content"."item_holds" SET "placed_by" = 'parent:' || substr("placed_by", 10) WHERE "placed_by" LIKE 'customer:%';
--> statement-breakpoint
UPDATE "content"."transition_log" SET "by" = 'parent:' || substr("by", 10) WHERE "by" LIKE 'customer:%';
