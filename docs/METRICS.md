# Business metric calculations

All metrics are calculated on the server in `src/server/dashboard/metrics.ts` from raw
reservations and villas. The KPI cards, charts, and tables all come from the same calculation,
so they always agree.

## Attribution rules

| Type | Metrics | Counted by |
|------|---------|------------|
| Stay metrics | Revenue, RNS, ADR, OCC, RevPAR, trends, Top villas, Revenue by area | Each **night stayed** inside the period |
| Booking metrics | RSV, Lead Time, Source mix, Country mix, Cancellation | Each reservation, by **check-in date** |

- A stay that crosses a month boundary is split: its revenue is spread evenly over its nights, and
  each night is counted in the month it falls in.
- Booking metrics use check-in date, so a reservation is never counted twice across periods.
- **Cancelled reservations** count only toward Cancellation. They never add revenue or nights.
- Reservations booked after the as-of date are ignored.

## Formulas

| Metric | Formula |
|--------|---------|
| RSV | Count of confirmed reservations checking in during the period |
| Revenue | Sum of room revenue for nights stayed in the period (excl. taxes/fees) |
| RNS | Count of nights stayed in the period |
| ADR | Revenue ÷ RNS |
| Bookable nights | For each villa: nights in the period on or after `activeFrom` (and up to `activeTo`) |
| OCC | RNS ÷ Bookable nights × 100 |
| RevPAR | Revenue ÷ Bookable nights |
| Lead Time | Average of (check-in − booking date) in days, over RSV |
| Cancellation | Cancelled ÷ (confirmed + cancelled), by check-in date |

If a denominator is zero, the metric shows "–" instead of 0.

**Source filter and OCC:** bookable nights do not depend on the booking source. With a Source
filter applied, OCC is "share of all bookable nights filled by that source".

## Period and comparison

- Year without month = the whole year. No year = the current (as-of) year.
- A custom date range replaces Year/Month.
- The dashboard shows **actuals only**. A period that runs past the as-of date is cut at the
  as-of date and labelled "(to date)".
- The comparison is the **previous equivalent period**:
  - whole months: the same number of months earlier (March → February, 2026 → 2025);
  - year-to-date: the same dates a year earlier (1 Jan–10 Dec 2026 vs 1 Jan–10 Dec 2025);
  - any other range: the same number of days immediately before.
- Change is shown as **%** for counts and amounts, and as **percentage points (pp)** for rates
  (OCC, Cancellation).
- Green ▲ / red ▼ means better / worse. Lead Time has no good or bad direction, so it is gray.

## Trend charts

- Ranges of up to 62 days are shown daily; longer ranges are shown monthly.
- A month cut short by the period (e.g. December to date) is marked `Dec*`, and its tooltip says
  which days it covers, so it is not mistaken for a drop.

## Country mix

The 7 largest guest countries **across the whole dataset** keep their own slice and fixed color.
Everything else is grouped as "Other". This way a country keeps the same color under every filter.

## Dummy data

`src/server/data/dummy/generator.ts` builds a seeded, repeatable dataset of 72 villas in Bali with
reservations from Jan 2024 to the as-of date, plus bookings already on the books for later dates.
It models seasonality (peaks in Jul–Aug and the holidays, dips in Feb and Nov), year-over-year
growth, villas onboarding at different dates, lead times, stay lengths, booking sources, guest
countries, and about 8% cancellations. Only raw facts are generated; no KPI is stored or invented.
