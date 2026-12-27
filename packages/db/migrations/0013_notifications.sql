CREATE SCHEMA "notifications";
--> statement-breakpoint
CREATE TABLE "notifications"."blocked_addresses" (
	"address_hash" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"last_reported_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications"."deleted_accounts" (
	"account_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"deleted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "deleted_accounts_account_id_brand_id_pk" PRIMARY KEY("account_id","brand_id")
);
--> statement-breakpoint
CREATE TABLE "notifications"."deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"notice_id" text NOT NULL,
	"alert_type" text NOT NULL,
	"recipient_kind" text NOT NULL,
	"recipient_ref" text NOT NULL,
	"channel" text NOT NULL,
	"push_registration_id" text,
	"lane" text NOT NULL,
	"rank" integer NOT NULL,
	"state" text NOT NULL,
	"attempts" integer NOT NULL,
	"read_failures" integer NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"retry_window_start" timestamp with time zone NOT NULL,
	"stale_at" timestamp with time zone NOT NULL,
	"lease_until" timestamp with time zone,
	"lease_token" text,
	"drop_reason" text,
	"failure_reason" text,
	"sent_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"accepted_attempt" integer,
	"not_delivered_at" timestamp with time zone,
	"not_delivered_attempt" integer,
	"not_delivered_reason" text,
	"maybe_sent" boolean NOT NULL,
	"address_finished_at" timestamp with time zone,
	"proof_for" text,
	"proof_reported" text,
	"created_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "deliveries_address_uq" UNIQUE NULLS NOT DISTINCT("notice_id","recipient_kind","recipient_ref","channel","push_registration_id")
);
--> statement-breakpoint
CREATE TABLE "notifications"."email_feedback" (
	"report_id" text PRIMARY KEY NOT NULL,
	"delivery_id" text NOT NULL,
	"attempt" integer,
	"kind" text NOT NULL,
	"reason" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"address_hash" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notifications"."muted_alerts" (
	"user_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"alert_type" text NOT NULL,
	"channel" text NOT NULL,
	CONSTRAINT "muted_alerts_user_id_brand_id_alert_type_channel_pk" PRIMARY KEY("user_id","brand_id","alert_type","channel")
);
--> statement-breakpoint
CREATE TABLE "notifications"."notices" (
	"id" text PRIMARY KEY NOT NULL,
	"alert_type" text NOT NULL,
	"source_key" text NOT NULL,
	"brand_id" text,
	"account_id" text,
	"language" text,
	"child_id" text,
	"session_id" text,
	"session_revision" integer,
	"assessment_id" text,
	"portion_id" text,
	"held_delivery_id" text,
	"invitation_id" text,
	"billing_notice_id" text,
	"deletion_id" text,
	"question_id" text,
	"source_document_id" text,
	"limit_subject_type" text,
	"limit_subject_id" text,
	"limit_key" text,
	"budget_percent" integer,
	"digest_week_ends_at" timestamp with time zone,
	"amount_cents" integer,
	"effective_on" date,
	"occurred_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"deadline" timestamp with time zone,
	"stale_at" timestamp with time zone NOT NULL,
	"state" text NOT NULL,
	"drop_reason" text,
	"plan_at" timestamp with time zone NOT NULL,
	"plan_attempts" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "notices_source_key_unique" UNIQUE("source_key")
);
--> statement-breakpoint
CREATE TABLE "notifications"."planning_omissions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"notice_id" text NOT NULL,
	"user_id" text,
	"channel" text,
	"reason" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications"."push_registrations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"installation_id" text NOT NULL,
	"token" text NOT NULL,
	"via_kind" text NOT NULL,
	"via_id" text NOT NULL,
	"notifications_allowed" boolean NOT NULL,
	"refreshed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "push_registrations_installation_uq" UNIQUE("installation_id","user_id","brand_id")
);
--> statement-breakpoint
CREATE TABLE "notifications"."staff_actions" (
	"id" text PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"delivery_id" text,
	"user_id" text,
	"staff_user_id" text NOT NULL,
	"reason" text NOT NULL,
	"outcome" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications"."deliveries" ADD CONSTRAINT "deliveries_notice_id_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "notifications"."notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications"."planning_omissions" ADD CONSTRAINT "planning_omissions_notice_id_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "notifications"."notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blocked_addresses_reported_idx" ON "notifications"."blocked_addresses" USING btree ("last_reported_at");--> statement-breakpoint
CREATE INDEX "deleted_accounts_at_idx" ON "notifications"."deleted_accounts" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "deliveries_due_idx" ON "notifications"."deliveries" USING btree ("lane","rank","next_attempt_at") WHERE state = 'pending';--> statement-breakpoint
CREATE INDEX "deliveries_lease_idx" ON "notifications"."deliveries" USING btree ("lease_until") WHERE lease_until is not null;--> statement-breakpoint
CREATE INDEX "deliveries_unconfirmed_idx" ON "notifications"."deliveries" USING btree ("next_attempt_at") WHERE state = 'unconfirmed';--> statement-breakpoint
CREATE INDEX "deliveries_address_open_idx" ON "notifications"."deliveries" USING btree ("alert_type") WHERE address_finished_at is null and state in ('sent', 'failed', 'dropped');--> statement-breakpoint
CREATE INDEX "deliveries_recipient_idx" ON "notifications"."deliveries" USING btree ("recipient_ref");--> statement-breakpoint
CREATE INDEX "email_feedback_open_idx" ON "notifications"."email_feedback" USING btree ("received_at") WHERE processed_at is null;--> statement-breakpoint
CREATE INDEX "email_feedback_delivery_idx" ON "notifications"."email_feedback" USING btree ("delivery_id");--> statement-breakpoint
CREATE INDEX "email_feedback_received_idx" ON "notifications"."email_feedback" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "notices_to_plan_idx" ON "notifications"."notices" USING btree ("plan_at") WHERE state = 'waiting';--> statement-breakpoint
CREATE INDEX "notices_account_idx" ON "notifications"."notices" USING btree ("account_id","brand_id","created_at");--> statement-breakpoint
CREATE INDEX "notices_type_idx" ON "notifications"."notices" USING btree ("alert_type","created_at");--> statement-breakpoint
CREATE INDEX "notices_held_delivery_idx" ON "notifications"."notices" USING btree ("held_delivery_id") WHERE held_delivery_id is not null;--> statement-breakpoint
CREATE INDEX "notices_child_idx" ON "notifications"."notices" USING btree ("child_id") WHERE child_id is not null;--> statement-breakpoint
CREATE INDEX "notices_due_idx" ON "notifications"."notices" USING btree ("due_at");--> statement-breakpoint
CREATE INDEX "planning_omissions_notice_idx" ON "notifications"."planning_omissions" USING btree ("notice_id");--> statement-breakpoint
CREATE INDEX "planning_omissions_user_idx" ON "notifications"."planning_omissions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "push_registrations_user_idx" ON "notifications"."push_registrations" USING btree ("user_id","brand_id");--> statement-breakpoint
CREATE INDEX "push_registrations_token_idx" ON "notifications"."push_registrations" USING btree ("token");--> statement-breakpoint
CREATE INDEX "push_registrations_via_idx" ON "notifications"."push_registrations" USING btree ("via_id");--> statement-breakpoint
CREATE INDEX "staff_actions_delivery_idx" ON "notifications"."staff_actions" USING btree ("delivery_id");--> statement-breakpoint
CREATE INDEX "staff_actions_user_idx" ON "notifications"."staff_actions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "staff_actions_at_idx" ON "notifications"."staff_actions" USING btree ("at");