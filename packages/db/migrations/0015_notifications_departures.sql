CREATE TABLE "notifications"."departures" (
	"user_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"mark" text NOT NULL,
	"departed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "departures_user_id_brand_id_pk" PRIMARY KEY("user_id","brand_id")
);
--> statement-breakpoint
CREATE INDEX "departures_at_idx" ON "notifications"."departures" USING btree ("departed_at");