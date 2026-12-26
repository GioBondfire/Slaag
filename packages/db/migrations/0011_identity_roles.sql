-- Identity's database role (as slaag_content in 0001): created now, used for connections later.
-- The migration role owns every table; context roles only receive grants.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'slaag_identity') THEN CREATE ROLE slaag_identity NOLOGIN; END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA identity TO slaag_identity;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA identity TO slaag_identity;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA identity GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO slaag_identity;
--> statement-breakpoint
GRANT USAGE ON SCHEMA system TO slaag_identity;
--> statement-breakpoint
GRANT INSERT ON system.outbox TO slaag_identity;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE system.outbox_id_seq TO slaag_identity;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON system.usage_limits, system.usage_limit_refunds TO slaag_identity;
