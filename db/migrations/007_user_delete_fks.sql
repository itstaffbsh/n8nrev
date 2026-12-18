-- Allow permanently deleting a user without losing historical forecasts, comments, sync runs,
-- or audit log entries. References to a deleted user become NULL instead of blocking deletion.

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_created_by_fkey,
  ADD CONSTRAINT users_created_by_fkey FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE password_tokens
  DROP CONSTRAINT IF EXISTS password_tokens_created_by_fkey,
  ADD CONSTRAINT password_tokens_created_by_fkey FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE audit_log
  DROP CONSTRAINT IF EXISTS audit_log_actor_id_fkey,
  ADD CONSTRAINT audit_log_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE forecasts
  DROP CONSTRAINT IF EXISTS forecasts_submitted_by_fkey,
  ADD CONSTRAINT forecasts_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES users (id) ON DELETE SET NULL,
  DROP CONSTRAINT IF EXISTS forecasts_created_by_fkey,
  ADD CONSTRAINT forecasts_created_by_fkey FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE forecast_revisions
  DROP CONSTRAINT IF EXISTS forecast_revisions_created_by_fkey,
  ADD CONSTRAINT forecast_revisions_created_by_fkey FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE forecast_events
  DROP CONSTRAINT IF EXISTS forecast_events_actor_id_fkey,
  ADD CONSTRAINT forecast_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE forecast_comments
  ALTER COLUMN author_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS forecast_comments_author_id_fkey,
  ADD CONSTRAINT forecast_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE sync_runs
  DROP CONSTRAINT IF EXISTS sync_runs_triggered_by_fkey,
  ADD CONSTRAINT sync_runs_triggered_by_fkey FOREIGN KEY (triggered_by) REFERENCES users (id) ON DELETE SET NULL;
