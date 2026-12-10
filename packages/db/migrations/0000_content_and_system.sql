CREATE SCHEMA "content";
--> statement-breakpoint
CREATE SCHEMA "system";
--> statement-breakpoint
CREATE TABLE "content"."catalogue_anchors" (
	"anchor_id" text PRIMARY KEY NOT NULL,
	"fact_id" text NOT NULL,
	"source_document_id" text NOT NULL,
	"live" boolean NOT NULL,
	"edition_label" text,
	"page_numbers" integer[] NOT NULL,
	"index_node_id" text,
	"position_type" text NOT NULL,
	"tier" text NOT NULL,
	"weight" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."catalogue_facts" (
	"fact_id" text PRIMARY KEY NOT NULL,
	"live" boolean NOT NULL,
	"language" text NOT NULL,
	"subject" text NOT NULL,
	"merged_from" text[] NOT NULL,
	"split_from" text,
	"merged_into" text,
	"split_into" text[] NOT NULL,
	"links" jsonb NOT NULL,
	"approved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "content"."catalogue_questions" (
	"question_id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"live" boolean NOT NULL,
	"fact_ids" text[] NOT NULL,
	"anchor_ids" text[] NOT NULL,
	"snapshot" jsonb
);
--> statement-breakpoint
CREATE TABLE "content"."anchor_versions" (
	"anchor_id" text NOT NULL,
	"number" integer NOT NULL,
	"state" text NOT NULL,
	"based_on" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"feedback" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"approval" text,
	"edit_impact" text,
	"rejection_reason" text,
	"doubts" text[],
	"queue" text,
	"page_version_ids" text[] NOT NULL,
	"page_numbers" integer[] NOT NULL,
	"edition_label" text,
	"section" text,
	"region_page_version_id" text NOT NULL,
	"region_x" double precision NOT NULL,
	"region_y" double precision NOT NULL,
	"region_width" double precision NOT NULL,
	"region_height" double precision NOT NULL,
	"continues_on_page_version_id" text,
	"continues_on" jsonb,
	"verbatim" text NOT NULL,
	"index_node_id" text,
	"standard_ids" text[] NOT NULL,
	"standard_node_ids" text[] NOT NULL,
	"standard_override" boolean NOT NULL,
	"position_type" text NOT NULL,
	"importance_tier" text NOT NULL,
	"importance_weight" integer NOT NULL,
	"importance_signal" text,
	CONSTRAINT "anchor_versions_anchor_id_number_pk" PRIMARY KEY("anchor_id","number")
);
--> statement-breakpoint
CREATE TABLE "content"."anchors" (
	"id" text PRIMARY KEY NOT NULL,
	"fact_id" text NOT NULL,
	"source_document_id" text NOT NULL,
	"retired_at" timestamp with time zone,
	"retired_by" text,
	"retired_reason" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."exhibit_alternative_versions" (
	"exhibit_id" text NOT NULL,
	"number" integer NOT NULL,
	"state" text NOT NULL,
	"based_on" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"feedback" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"approval" text,
	"edit_impact" text,
	"rejection_reason" text,
	"doubts" text[],
	"queue" text,
	"media_ref" text NOT NULL,
	"description" text NOT NULL,
	CONSTRAINT "exhibit_alternative_versions_exhibit_id_number_pk" PRIMARY KEY("exhibit_id","number")
);
--> statement-breakpoint
CREATE TABLE "content"."exhibits" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"page_version_id" text NOT NULL,
	"region_x" double precision NOT NULL,
	"region_y" double precision NOT NULL,
	"region_width" double precision NOT NULL,
	"region_height" double precision NOT NULL,
	"type" text NOT NULL,
	"caption" text NOT NULL,
	"media_ref" text NOT NULL,
	"linked_fact_ids" text[] NOT NULL,
	"retired_at" timestamp with time zone,
	"retired_by" text,
	"retired_reason" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."fact_core_versions" (
	"fact_id" text NOT NULL,
	"number" integer NOT NULL,
	"state" text NOT NULL,
	"based_on" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"feedback" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"approval" text,
	"edit_impact" text,
	"rejection_reason" text,
	"doubts" text[],
	"queue" text,
	"canonical_statement" text NOT NULL,
	"paraphrases" text[] NOT NULL,
	"fact_type" text NOT NULL,
	"key_terms" text[] NOT NULL,
	CONSTRAINT "fact_core_versions_fact_id_number_pk" PRIMARY KEY("fact_id","number")
);
--> statement-breakpoint
CREATE TABLE "content"."fact_links" (
	"fact_id" text NOT NULL,
	"version" integer NOT NULL,
	"ord" integer NOT NULL,
	"type" text NOT NULL,
	"target_fact_id" text NOT NULL,
	"position" integer,
	CONSTRAINT "fact_links_fact_id_version_ord_pk" PRIMARY KEY("fact_id","version","ord")
);
--> statement-breakpoint
CREATE TABLE "content"."facts" (
	"id" text PRIMARY KEY NOT NULL,
	"language" text NOT NULL,
	"subject" text NOT NULL,
	"merged_from" text[] NOT NULL,
	"split_from" text,
	"merged_into" text,
	"split_into" text[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"retired_at" timestamp with time zone,
	"retired_by" text,
	"retired_reason" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."link_set_versions" (
	"fact_id" text NOT NULL,
	"number" integer NOT NULL,
	"state" text NOT NULL,
	"based_on" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"feedback" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"approval" text,
	"edit_impact" text,
	"rejection_reason" text,
	"doubts" text[],
	"queue" text,
	CONSTRAINT "link_set_versions_fact_id_number_pk" PRIMARY KEY("fact_id","number")
);
--> statement-breakpoint
CREATE TABLE "content"."link_sets" (
	"fact_id" text PRIMARY KEY NOT NULL,
	"retired_at" timestamp with time zone,
	"retired_by" text,
	"retired_reason" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."ai_routes" (
	"task_kind" text NOT NULL,
	"role" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"sample_rate" double precision,
	"set_by" text NOT NULL,
	"set_at" timestamp with time zone NOT NULL,
	"eval_run_id" text,
	CONSTRAINT "ai_routes_task_kind_role_pk" PRIMARY KEY("task_kind","role")
);
--> statement-breakpoint
CREATE TABLE "content"."ai_routing_tables" (
	"id" text PRIMARY KEY NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."ai_tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"subject" jsonb NOT NULL,
	"attempt" integer NOT NULL,
	"input" jsonb,
	"context" jsonb,
	"urgency" text NOT NULL,
	"provider" text,
	"model" text,
	"prompt_version" text,
	"route_role" text NOT NULL,
	"champion_task_id" text,
	"status" text NOT NULL,
	"output" jsonb,
	"failure" jsonb,
	"cost_micro_usd" bigint NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"collected_at" timestamp with time zone,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."eval_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"task_kind" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"passed" text NOT NULL,
	"scores" jsonb NOT NULL,
	"ran_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."fact_candidates" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"page_version_id" text NOT NULL,
	"language" text NOT NULL,
	"subject" text NOT NULL,
	"canonical_statement" text NOT NULL,
	"paraphrases" text[] NOT NULL,
	"fact_type" text NOT NULL,
	"key_terms" text[] NOT NULL,
	"anchor" jsonb NOT NULL,
	"links" jsonb NOT NULL,
	"proposal" jsonb,
	"review" text NOT NULL,
	"doubts" text[] NOT NULL,
	"status" text NOT NULL,
	"resolution" jsonb,
	"history" jsonb NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."question_versions" (
	"question_id" text NOT NULL,
	"number" integer NOT NULL,
	"state" text NOT NULL,
	"based_on" integer,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"feedback" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"approval" text,
	"edit_impact" text,
	"rejection_reason" text,
	"doubts" text[],
	"queue" text,
	"type" text NOT NULL,
	"difficulty" text NOT NULL,
	"fact_ids" text[] NOT NULL,
	"anchor_ids" text[] NOT NULL,
	"exhibit_id" text,
	"basis" text NOT NULL,
	"body" jsonb NOT NULL,
	"model_answer" jsonb NOT NULL,
	"rubric" jsonb NOT NULL,
	CONSTRAINT "question_versions_question_id_number_pk" PRIMARY KEY("question_id","number")
);
--> statement-breakpoint
CREATE TABLE "content"."questions" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"generation_run_id" text,
	"retired_at" timestamp with time zone,
	"retired_by" text,
	"retired_reason" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."generation_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"started_by" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"mode" text NOT NULL,
	"urgency" text NOT NULL,
	"selection" jsonb NOT NULL,
	"options" jsonb NOT NULL,
	"units" jsonb NOT NULL,
	"recorded_unit_keys" text[] NOT NULL,
	"per_source" jsonb NOT NULL,
	"cost_micro_usd" integer NOT NULL,
	"routes" text[] NOT NULL,
	"status" text NOT NULL,
	"completed_at" timestamp with time zone,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."problem_reports" (
	"id" text PRIMARY KEY NOT NULL,
	"question_id" text NOT NULL,
	"question_version" integer NOT NULL,
	"reporter_role" text NOT NULL,
	"reporter_id" text NOT NULL,
	"reason" text NOT NULL,
	"status" text NOT NULL,
	"reported_at" timestamp with time zone NOT NULL,
	"resolved_by" text,
	"resolved_at" timestamp with time zone,
	"outcome" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."review_batch_questions" (
	"batch_id" text NOT NULL,
	"question_id" text NOT NULL,
	"ord" integer NOT NULL,
	"sampled" boolean NOT NULL,
	"verdict" text,
	CONSTRAINT "review_batch_questions_batch_id_question_id_pk" PRIMARY KEY("batch_id","question_id")
);
--> statement-breakpoint
CREATE TABLE "content"."review_batches" (
	"id" text PRIMARY KEY NOT NULL,
	"generation_run_id" text NOT NULL,
	"source_document_id" text NOT NULL,
	"status" text NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."reviewer_modes" (
	"id" text PRIMARY KEY NOT NULL,
	"scope_kind" text NOT NULL,
	"scope_value" text NOT NULL,
	"mode" text NOT NULL,
	"set_by" text NOT NULL,
	"set_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."spot_check_tallies" (
	"source_document_id" text NOT NULL,
	"item_kind" text NOT NULL,
	"lifetime_passed" integer NOT NULL,
	"lifetime_failed" integer NOT NULL,
	"window_passed" integer NOT NULL,
	"window_failed" integer NOT NULL,
	"paused_by" text,
	"paused_at" timestamp with time zone,
	"revision" integer NOT NULL,
	CONSTRAINT "spot_check_tallies_source_document_id_item_kind_pk" PRIMARY KEY("source_document_id","item_kind")
);
--> statement-breakpoint
CREATE TABLE "content"."spot_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"item_kind" text NOT NULL,
	"item_id" text NOT NULL,
	"version" integer NOT NULL,
	"source_document_id" text NOT NULL,
	"drawn_at" timestamp with time zone NOT NULL,
	"verdict" text,
	"checked_by" text,
	"checked_at" timestamp with time zone,
	"error_type" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."brand_content_licences" (
	"brand_id" text NOT NULL,
	"source_document_id" text NOT NULL,
	"active" boolean NOT NULL,
	"changed_by" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "brand_content_licences_brand_id_source_document_id_pk" PRIMARY KEY("brand_id","source_document_id")
);
--> statement-breakpoint
CREATE TABLE "content"."index_nodes" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"parent_id" text,
	"level" text NOT NULL,
	"title" text NOT NULL,
	"page_from" integer,
	"page_to" integer,
	"order" integer NOT NULL,
	"standard_ids" text[] NOT NULL,
	"standard_node_ids" text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."index_tree_history" (
	"source_document_id" text NOT NULL,
	"tree_revision" integer NOT NULL,
	"kind" text NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "index_tree_history_source_document_id_tree_revision_kind_pk" PRIMARY KEY("source_document_id","tree_revision","kind")
);
--> statement-breakpoint
CREATE TABLE "content"."index_trees" (
	"source_document_id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"tree_revision" integer NOT NULL,
	"proposal" jsonb,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."page_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"upload_id" text NOT NULL,
	"edition_label" text,
	"file_index" integer NOT NULL,
	"spread_half" text,
	"image_ref" text,
	"printed_page_number" integer,
	"page_id" text,
	"state" text NOT NULL,
	"failure_step" text,
	"failure_reason" text,
	"failure_kind" text,
	"failure_provider_message" text,
	"failure_at" timestamp with time zone,
	"attempts" jsonb NOT NULL,
	"transcription" jsonb,
	"quality" jsonb,
	"provenance" jsonb NOT NULL,
	"placement_status" text NOT NULL,
	"placement_node_ids" text[] NOT NULL,
	"candidate_ids" text[] NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."pages" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"edition_label" text,
	"page_number" integer NOT NULL,
	"version_ids" text[] NOT NULL,
	"current_version_id" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."series" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"logo_ref" text,
	"notes" text DEFAULT '' NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."source_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"series_id" text,
	"edition" text,
	"isbn" text,
	"grade" integer,
	"subject" text NOT NULL,
	"language" text NOT NULL,
	"cover_ref" text,
	"openness" text NOT NULL,
	"standard_id" text,
	"has_content" boolean DEFAULT false NOT NULL,
	"toc_file_id" text,
	"toc_revision" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."source_pipelines" (
	"source_document_id" text PRIMARY KEY NOT NULL,
	"consecutive_failures" integer NOT NULL,
	"paused_at" timestamp with time zone,
	"paused_failures" integer,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."uploads" (
	"id" text PRIMARY KEY NOT NULL,
	"source_document_id" text NOT NULL,
	"source_file_id" text NOT NULL,
	"file_revision" text NOT NULL,
	"grade" integer,
	"section" text,
	"page_range_from" integer[] NOT NULL,
	"page_range_to" integer[] NOT NULL,
	"edition_label" text,
	"uploaded_by" text NOT NULL,
	"uploaded_at" timestamp with time zone NOT NULL,
	"urgency" text NOT NULL,
	"page_version_ids" text[] NOT NULL,
	"rendered" boolean NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."standard_node_candidates" (
	"id" text PRIMARY KEY NOT NULL,
	"standard_id" text NOT NULL,
	"source_document_id" text NOT NULL,
	"language" text NOT NULL,
	"level" integer NOT NULL,
	"parent_candidate_id" text,
	"order" integer NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"content_items" text[] NOT NULL,
	"proposed_match_node_id" text,
	"status" text NOT NULL,
	"resulting_node_id" text,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."standard_node_texts" (
	"node_id" text NOT NULL,
	"language" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"content_items" text[] NOT NULL,
	CONSTRAINT "standard_node_texts_node_id_language_pk" PRIMARY KEY("node_id","language")
);
--> statement-breakpoint
CREATE TABLE "content"."standard_nodes" (
	"id" text PRIMARY KEY NOT NULL,
	"standard_id" text NOT NULL,
	"level" integer NOT NULL,
	"parent_id" text,
	"order" integer NOT NULL,
	"teaching_time_hours" double precision,
	"assessment_weighting" double precision,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."standards" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"level_names" text[] NOT NULL,
	"mapping_depth" integer NOT NULL,
	"openness" text NOT NULL,
	"revision" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content"."item_holds" (
	"item_kind" text NOT NULL,
	"item_id" text NOT NULL,
	"reason" text NOT NULL,
	"placed_at" timestamp with time zone NOT NULL,
	"placed_by" text NOT NULL,
	"cause" text,
	CONSTRAINT "item_holds_item_kind_item_id_reason_pk" PRIMARY KEY("item_kind","item_id","reason")
);
--> statement-breakpoint
CREATE TABLE "content"."transition_log" (
	"item_kind" text NOT NULL,
	"item_id" text NOT NULL,
	"seq" integer NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"by" text NOT NULL,
	"version" integer,
	"from" text NOT NULL,
	"to" text NOT NULL,
	"reason" text,
	CONSTRAINT "transition_log_item_kind_item_id_seq_pk" PRIMARY KEY("item_kind","item_id","seq")
);
--> statement-breakpoint
CREATE TABLE "system"."outbox" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"event_id" text NOT NULL,
	"context" text NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"relayed_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "outbox_event_id_unique" UNIQUE("event_id")
);
--> statement-breakpoint
CREATE TABLE "system"."usage_limits" (
	"subject_type" text NOT NULL,
	"subject_id" text NOT NULL,
	"limit_key" text NOT NULL,
	"window" text NOT NULL,
	"used" bigint DEFAULT 0 NOT NULL,
	"limit" bigint NOT NULL,
	"flagged_at" timestamp with time zone,
	CONSTRAINT "usage_limits_subject_type_subject_id_limit_key_window_pk" PRIMARY KEY("subject_type","subject_id","limit_key","window")
);
--> statement-breakpoint
ALTER TABLE "content"."anchor_versions" ADD CONSTRAINT "anchor_versions_anchor_id_anchors_id_fk" FOREIGN KEY ("anchor_id") REFERENCES "content"."anchors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."anchors" ADD CONSTRAINT "anchors_fact_id_facts_id_fk" FOREIGN KEY ("fact_id") REFERENCES "content"."facts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."anchors" ADD CONSTRAINT "anchors_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."exhibit_alternative_versions" ADD CONSTRAINT "exhibit_alternative_versions_exhibit_id_exhibits_id_fk" FOREIGN KEY ("exhibit_id") REFERENCES "content"."exhibits"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."exhibits" ADD CONSTRAINT "exhibits_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."exhibits" ADD CONSTRAINT "exhibits_page_version_id_page_versions_id_fk" FOREIGN KEY ("page_version_id") REFERENCES "content"."page_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."fact_core_versions" ADD CONSTRAINT "fact_core_versions_fact_id_facts_id_fk" FOREIGN KEY ("fact_id") REFERENCES "content"."facts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."fact_links" ADD CONSTRAINT "fact_links_target_fact_id_facts_id_fk" FOREIGN KEY ("target_fact_id") REFERENCES "content"."facts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."link_set_versions" ADD CONSTRAINT "link_set_versions_fact_id_link_sets_fact_id_fk" FOREIGN KEY ("fact_id") REFERENCES "content"."link_sets"("fact_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."link_sets" ADD CONSTRAINT "link_sets_fact_id_facts_id_fk" FOREIGN KEY ("fact_id") REFERENCES "content"."facts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."fact_candidates" ADD CONSTRAINT "fact_candidates_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."fact_candidates" ADD CONSTRAINT "fact_candidates_page_version_id_page_versions_id_fk" FOREIGN KEY ("page_version_id") REFERENCES "content"."page_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."question_versions" ADD CONSTRAINT "question_versions_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "content"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."questions" ADD CONSTRAINT "questions_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."problem_reports" ADD CONSTRAINT "problem_reports_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "content"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."review_batch_questions" ADD CONSTRAINT "review_batch_questions_batch_id_review_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "content"."review_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."review_batch_questions" ADD CONSTRAINT "review_batch_questions_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "content"."questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."review_batches" ADD CONSTRAINT "review_batches_generation_run_id_generation_runs_id_fk" FOREIGN KEY ("generation_run_id") REFERENCES "content"."generation_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."brand_content_licences" ADD CONSTRAINT "brand_content_licences_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."index_nodes" ADD CONSTRAINT "index_nodes_source_document_id_index_trees_source_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."index_trees"("source_document_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."index_nodes" ADD CONSTRAINT "index_nodes_parent_id_index_nodes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "content"."index_nodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."index_tree_history" ADD CONSTRAINT "index_tree_history_source_document_id_index_trees_source_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."index_trees"("source_document_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."index_trees" ADD CONSTRAINT "index_trees_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."page_versions" ADD CONSTRAINT "page_versions_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."page_versions" ADD CONSTRAINT "page_versions_upload_id_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "content"."uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."page_versions" ADD CONSTRAINT "page_versions_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "content"."pages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."pages" ADD CONSTRAINT "pages_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."source_documents" ADD CONSTRAINT "source_documents_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "content"."series"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."source_pipelines" ADD CONSTRAINT "source_pipelines_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."uploads" ADD CONSTRAINT "uploads_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."standard_node_candidates" ADD CONSTRAINT "standard_node_candidates_standard_id_standards_id_fk" FOREIGN KEY ("standard_id") REFERENCES "content"."standards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."standard_node_candidates" ADD CONSTRAINT "standard_node_candidates_source_document_id_source_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "content"."source_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."standard_node_texts" ADD CONSTRAINT "standard_node_texts_node_id_standard_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "content"."standard_nodes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content"."standard_nodes" ADD CONSTRAINT "standard_nodes_standard_id_standards_id_fk" FOREIGN KEY ("standard_id") REFERENCES "content"."standards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalogue_anchors_scope_idx" ON "content"."catalogue_anchors" USING btree ("source_document_id","live","index_node_id");--> statement-breakpoint
CREATE INDEX "catalogue_questions_facts_idx" ON "content"."catalogue_questions" USING gin ("fact_ids");--> statement-breakpoint
CREATE INDEX "catalogue_questions_source_idx" ON "content"."catalogue_questions" USING btree ("source_document_id","live");--> statement-breakpoint
CREATE INDEX "anchor_versions_page_versions_idx" ON "content"."anchor_versions" USING gin ("page_version_ids");--> statement-breakpoint
CREATE INDEX "anchor_versions_standard_nodes_idx" ON "content"."anchor_versions" USING gin ("standard_node_ids");--> statement-breakpoint
CREATE INDEX "anchors_fact_idx" ON "content"."anchors" USING btree ("fact_id");--> statement-breakpoint
CREATE INDEX "anchors_source_idx" ON "content"."anchors" USING btree ("source_document_id");--> statement-breakpoint
CREATE INDEX "exhibits_page_version_idx" ON "content"."exhibits" USING btree ("page_version_id");--> statement-breakpoint
CREATE INDEX "exhibits_facts_idx" ON "content"."exhibits" USING gin ("linked_fact_ids");--> statement-breakpoint
CREATE INDEX "fact_links_target_idx" ON "content"."fact_links" USING btree ("target_fact_id");--> statement-breakpoint
CREATE INDEX "ai_tasks_status_idx" ON "content"."ai_tasks" USING btree ("status");--> statement-breakpoint
CREATE INDEX "ai_tasks_champion_idx" ON "content"."ai_tasks" USING btree ("champion_task_id");--> statement-breakpoint
CREATE INDEX "fact_candidates_page_version_idx" ON "content"."fact_candidates" USING btree ("page_version_id");--> statement-breakpoint
CREATE INDEX "fact_candidates_queue_idx" ON "content"."fact_candidates" USING btree ("status","review");--> statement-breakpoint
CREATE INDEX "question_versions_facts_idx" ON "content"."question_versions" USING gin ("fact_ids");--> statement-breakpoint
CREATE INDEX "question_versions_anchors_idx" ON "content"."question_versions" USING gin ("anchor_ids");--> statement-breakpoint
CREATE INDEX "questions_run_idx" ON "content"."questions" USING btree ("generation_run_id");--> statement-breakpoint
CREATE INDEX "generation_runs_completed_idx" ON "content"."generation_runs" USING btree ("completed_at");--> statement-breakpoint
CREATE INDEX "problem_reports_open_idx" ON "content"."problem_reports" USING btree ("question_id","status");--> statement-breakpoint
CREATE INDEX "spot_checks_item_idx" ON "content"."spot_checks" USING btree ("item_kind","item_id","version");--> statement-breakpoint
CREATE INDEX "index_nodes_source_idx" ON "content"."index_nodes" USING btree ("source_document_id");--> statement-breakpoint
CREATE INDEX "page_versions_source_idx" ON "content"."page_versions" USING btree ("source_document_id","state");--> statement-breakpoint
CREATE INDEX "page_versions_upload_idx" ON "content"."page_versions" USING btree ("upload_id");--> statement-breakpoint
CREATE INDEX "page_versions_number_idx" ON "content"."page_versions" USING btree ("source_document_id","edition_label","printed_page_number");--> statement-breakpoint
CREATE UNIQUE INDEX "series_name_uq" ON "content"."series" USING btree ("name");--> statement-breakpoint
CREATE INDEX "source_documents_series_idx" ON "content"."source_documents" USING btree ("series_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uploads_file_revision_uq" ON "content"."uploads" USING btree ("source_file_id","file_revision");--> statement-breakpoint
CREATE INDEX "standard_node_candidates_source_idx" ON "content"."standard_node_candidates" USING btree ("source_document_id");--> statement-breakpoint
CREATE INDEX "standard_nodes_standard_idx" ON "content"."standard_nodes" USING btree ("standard_id");--> statement-breakpoint
CREATE INDEX "transition_log_at_idx" ON "content"."transition_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "outbox_unrelayed_idx" ON "system"."outbox" USING btree ("id") WHERE relayed_at is null;