CREATE SCHEMA "identity";
--> statement-breakpoint
CREATE TABLE "identity"."staff_permission_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"changed_by" text NOT NULL,
	"before" text[] NOT NULL,
	"after" text[] NOT NULL,
	"reason" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."deleted_links" (
	"link_id" text PRIMARY KEY NOT NULL,
	"deleted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."device_link_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"code_hash" text NOT NULL,
	"child_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"account_id" text NOT NULL,
	"issued_by" text NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"state" text NOT NULL,
	"ended_at" timestamp with time zone,
	"redeemed_link_id" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."linked_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"child_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"installation_id" text NOT NULL,
	"public_key" text NOT NULL,
	"label" text NOT NULL,
	"platform" text NOT NULL,
	"linked_at" timestamp with time zone NOT NULL,
	"linked_by" text NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"revocation_reason" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."sign_in_challenges" (
	"hash" text PRIMARY KEY NOT NULL,
	"link_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "identity"."pending_email_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"user_id" text NOT NULL,
	"recipient_sealed" text NOT NULL,
	"link_sealed" text,
	"brand_id" text,
	"language" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."erasure_runs" (
	"deletion_id" text PRIMARY KEY NOT NULL,
	"brand_id" text NOT NULL,
	"steps_done" text[] NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "identity"."rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "identity"."sign_in" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"sign_in_profile_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scope_app" text NOT NULL,
	"scope_brand" text,
	"method" text NOT NULL,
	"authenticated_at" timestamp with time zone NOT NULL,
	"handed_over_at" timestamp with time zone,
	CONSTRAINT "sign_in_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "identity"."sign_in_method" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"sign_in_profile_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"oauth_scope" text,
	"password_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."sign_in_profile" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"name" text NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sign_in_profile_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "identity"."verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "identity"."users" (
	"id" text PRIMARY KEY NOT NULL,
	"is_child" boolean NOT NULL,
	"sign_in_profile_ref" text,
	"staff_permissions" text[] NOT NULL,
	"back_office_activated_at" timestamp with time zone,
	"sign_ins_ended_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"erased_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system"."usage_limit_refunds" (
	"attempt_id" text PRIMARY KEY NOT NULL,
	"refunded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "system"."usage_limits" ADD COLUMN "blocked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "identity"."device_link_codes" ADD CONSTRAINT "device_link_codes_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "identity"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."device_link_codes" ADD CONSTRAINT "device_link_codes_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "identity"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."linked_devices" ADD CONSTRAINT "linked_devices_child_id_users_id_fk" FOREIGN KEY ("child_id") REFERENCES "identity"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."sign_in" ADD CONSTRAINT "sign_in_sign_in_profile_id_sign_in_profile_id_fk" FOREIGN KEY ("sign_in_profile_id") REFERENCES "identity"."sign_in_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."sign_in_method" ADD CONSTRAINT "sign_in_method_sign_in_profile_id_sign_in_profile_id_fk" FOREIGN KEY ("sign_in_profile_id") REFERENCES "identity"."sign_in_profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity"."users" ADD CONSTRAINT "users_sign_in_profile_ref_sign_in_profile_id_fk" FOREIGN KEY ("sign_in_profile_ref") REFERENCES "identity"."sign_in_profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_permission_changes_user_idx" ON "identity"."staff_permission_changes" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "device_link_codes_one_live_uq" ON "identity"."device_link_codes" USING btree ("child_id","brand_id") WHERE state = 'issued';--> statement-breakpoint
CREATE UNIQUE INDEX "device_link_codes_live_hash_uq" ON "identity"."device_link_codes" USING btree ("code_hash") WHERE state = 'issued';--> statement-breakpoint
CREATE INDEX "device_link_codes_hash_idx" ON "identity"."device_link_codes" USING btree ("code_hash");--> statement-breakpoint
CREATE INDEX "device_link_codes_issuer_idx" ON "identity"."device_link_codes" USING btree ("issued_by") WHERE state = 'issued';--> statement-breakpoint
CREATE INDEX "linked_devices_child_idx" ON "identity"."linked_devices" USING btree ("child_id","brand_id");--> statement-breakpoint
CREATE INDEX "sign_in_challenges_expires_idx" ON "identity"."sign_in_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "pending_email_deliveries_user_idx" ON "identity"."pending_email_deliveries" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX "pending_email_deliveries_expires_idx" ON "identity"."pending_email_deliveries" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "sign_in_profile_idx" ON "identity"."sign_in" USING btree ("sign_in_profile_id");--> statement-breakpoint
CREATE INDEX "sign_in_expires_idx" ON "identity"."sign_in" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "sign_in_method_profile_idx" ON "identity"."sign_in_method" USING btree ("sign_in_profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sign_in_method_provider_account_uq" ON "identity"."sign_in_method" USING btree ("provider_id","account_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "identity"."verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "verification_value_idx" ON "identity"."verification" USING btree ("value");--> statement-breakpoint
CREATE UNIQUE INDEX "users_sign_in_profile_uq" ON "identity"."users" USING btree ("sign_in_profile_ref");--> statement-breakpoint
CREATE INDEX "users_staff_idx" ON "identity"."users" USING btree ("id") WHERE cardinality("identity"."users"."staff_permissions") > 0;