-- Villas and reservations: the raw facts every dashboard metric is calculated from.

CREATE TABLE villas (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  bedrooms        smallint NOT NULL CHECK (bedrooms > 0),
  city            text NOT NULL,
  area            text NOT NULL,
  active_from     date NOT NULL,
  active_to       date,
  currency        char(3) NOT NULL DEFAULT 'IDR',
  -- Link to the record in an external system (e.g. PriceLabs listing id).
  external_source text,
  external_id     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (active_to IS NULL OR active_to >= active_from),
  UNIQUE (external_source, external_id)
);
CREATE INDEX villas_location_idx ON villas (city, area);

CREATE TABLE reservations (
  id              text PRIMARY KEY,
  villa_id        text NOT NULL REFERENCES villas (id),
  source          text NOT NULL,
  status          text NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
  booked_at       date NOT NULL,
  check_in        date NOT NULL,
  check_out       date NOT NULL,
  nights          smallint NOT NULL CHECK (nights > 0),
  revenue         numeric(16, 2) NOT NULL CHECK (revenue >= 0),
  currency        char(3) NOT NULL DEFAULT 'IDR',
  guest_country   text NOT NULL,
  cancelled_at    date,
  external_source text,
  external_id     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in),
  CHECK (check_out - check_in = nights),
  CHECK (booked_at <= check_in),
  CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  UNIQUE (external_source, external_id)
);
CREATE INDEX reservations_villa_checkin_idx ON reservations (villa_id, check_in);
CREATE INDEX reservations_stay_idx ON reservations (check_in, check_out);
CREATE INDEX reservations_booked_at_idx ON reservations (booked_at);
