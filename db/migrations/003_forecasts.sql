-- Monthly forecasts with full revision history, workflow events and comments.
-- The system forecast is stored once (system_values + revision 1) and is never overwritten.

CREATE TABLE forecasts (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_month         date NOT NULL CHECK (extract(day FROM target_month) = 1),
  scope                text NOT NULL DEFAULT 'portfolio',
  status               text NOT NULL CHECK (status IN ('draft', 'under_review', 'approved', 'overridden')),
  as_of_date           date NOT NULL,
  method_version       text NOT NULL,
  system_values        jsonb NOT NULL,
  otb_values           jsonb NOT NULL,
  inputs               jsonb NOT NULL,
  current_revision_id  uuid,
  approved_revision_id uuid,
  submitted_by         uuid REFERENCES users (id),
  created_by           uuid REFERENCES users (id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_month, scope)
);

CREATE TABLE forecast_revisions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  forecast_id uuid NOT NULL REFERENCES forecasts (id) ON DELETE CASCADE,
  revision_no integer NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('system', 'adjustment', 'override')),
  metric_values jsonb NOT NULL,
  reason      text,
  created_by  uuid REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (forecast_id, revision_no),
  CHECK (kind = 'system' OR length(trim(reason)) >= 10)
);

ALTER TABLE forecasts
  ADD CONSTRAINT forecasts_current_revision_fk FOREIGN KEY (current_revision_id) REFERENCES forecast_revisions (id),
  ADD CONSTRAINT forecasts_approved_revision_fk FOREIGN KEY (approved_revision_id) REFERENCES forecast_revisions (id);

CREATE TABLE forecast_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  forecast_id uuid NOT NULL REFERENCES forecasts (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('generated', 'adjusted', 'submitted', 'approved', 'returned', 'overridden')),
  from_status text,
  to_status   text,
  revision_id uuid REFERENCES forecast_revisions (id),
  note        text,
  actor_id    uuid REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forecast_events_forecast_idx ON forecast_events (forecast_id, created_at);

CREATE TABLE forecast_comments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  forecast_id uuid NOT NULL REFERENCES forecasts (id) ON DELETE CASCADE,
  author_id   uuid NOT NULL REFERENCES users (id),
  body        text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX forecast_comments_forecast_idx ON forecast_comments (forecast_id, created_at);
