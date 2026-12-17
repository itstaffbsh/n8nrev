-- Stay dates a sync run fully loaded (inclusive). The dashboard switches to a provider's data
-- only for periods inside a covered window, so a partial load never mixes with other data.
-- Written by the n8n Guesty workflow (provider 'guesty'); NULL for PriceLabs runs.

ALTER TABLE sync_runs
  ADD COLUMN coverage_from date,
  ADD COLUMN coverage_to   date,
  ADD CONSTRAINT sync_runs_coverage_check CHECK (
    (coverage_from IS NULL AND coverage_to IS NULL) OR (coverage_from IS NOT NULL AND coverage_to IS NOT NULL AND coverage_to >= coverage_from)
  );

CREATE INDEX sync_runs_coverage_idx ON sync_runs (provider, coverage_from, coverage_to) WHERE coverage_from IS NOT NULL;
