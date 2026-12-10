-- One database role per context, created now but not yet used for connections (ARCHITECTURE.md › data).
-- Switching enforcement on later: connect Content's adapters as slaag_content.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'slaag_content') THEN CREATE ROLE slaag_content NOLOGIN; END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA content TO slaag_content;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA content TO slaag_content;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA content GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO slaag_content;
--> statement-breakpoint
GRANT USAGE ON SCHEMA system TO slaag_content;
--> statement-breakpoint
GRANT INSERT ON system.outbox TO slaag_content;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE system.outbox_id_seq TO slaag_content;
