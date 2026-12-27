-- Notifications' database role (as slaag_identity in 0011): created now, used for connections later.
-- It reads and writes its own schema only; the one event it publishes is FeeChangeNoticeOutcome (N24).
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'slaag_notifications') THEN CREATE ROLE slaag_notifications NOLOGIN; END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA notifications TO slaag_notifications;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA notifications TO slaag_notifications;
--> statement-breakpoint
GRANT USAGE ON ALL SEQUENCES IN SCHEMA notifications TO slaag_notifications;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA notifications GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO slaag_notifications;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA notifications GRANT USAGE ON SEQUENCES TO slaag_notifications;
--> statement-breakpoint
GRANT USAGE ON SCHEMA system TO slaag_notifications;
--> statement-breakpoint
GRANT INSERT ON system.outbox TO slaag_notifications;
--> statement-breakpoint
GRANT USAGE ON SEQUENCE system.outbox_id_seq TO slaag_notifications;
