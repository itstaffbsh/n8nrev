-- Log of every data synchronisation run (PriceLabs and future providers).

CREATE TABLE sync_runs (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider             text NOT NULL,
  mode                 text NOT NULL CHECK (mode IN ('mock', 'live')),
  trigger              text NOT NULL CHECK (trigger IN ('manual', 'scheduled')),
  status               text NOT NULL CHECK (status IN ('running', 'succeeded', 'partial', 'failed')),
  started_at           timestamptz NOT NULL DEFAULT now(),
  finished_at          timestamptz,
  triggered_by         uuid REFERENCES users (id),
  listings_fetched     integer NOT NULL DEFAULT 0,
  reservations_fetched integer NOT NULL DEFAULT 0,
  inserted             integer NOT NULL DEFAULT 0,
  updated              integer NOT NULL DEFAULT 0,
  unchanged            integer NOT NULL DEFAULT 0,
  rejected             integer NOT NULL DEFAULT 0,
  errors               jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX sync_runs_started_idx ON sync_runs (provider, started_at DESC);
