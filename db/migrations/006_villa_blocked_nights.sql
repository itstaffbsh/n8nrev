-- Nights a villa could not be sold because its calendar was blocked (manual block, owner stay,
-- iCal, smart rule, …). Occupancy follows Guesty's Advanced Analytics rule: booked days ÷
-- bookable days, where blocked days are not bookable. Written by the n8n Guesty workflow.

CREATE TABLE villa_blocked_nights (
  villa_id text NOT NULL REFERENCES villas (id) ON DELETE CASCADE,
  night    date NOT NULL,
  -- Why it was blocked: Guesty block keys joined with '+' (m = manual, o = owner stay, ic = iCal, …).
  reason   text NOT NULL CHECK (length(reason) BETWEEN 1 AND 40),
  PRIMARY KEY (villa_id, night)
);

-- The n8n logins exist only on the Docker setup (docs/DATABASE.md); skip the grants elsewhere.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'n8n_writer') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON villa_blocked_nights TO n8n_writer;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'n8n_reader') THEN
    GRANT SELECT ON villa_blocked_nights TO n8n_reader;
  END IF;
END $$;
