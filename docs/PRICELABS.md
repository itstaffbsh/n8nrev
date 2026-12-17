# PriceLabs integration

## Status

| Part | Status |
|------|--------|
| Mock PriceLabs account | Working. It uses the real PriceLabs response format with dummy data, including new bookings, cancellations, owner blocks and deliberately broken rows |
| Validation, mapping, sync, run history, scheduled sync | Working and tested |
| Live client (`HttpPriceLabsClient`) | Written from PriceLabs' published API docs. **Not yet run against a real account**, because no API key was available |

Without `PRICELABS_API_KEY` the app uses the mock account. With a key it calls PriceLabs.
The Data sync page shows which mode is active.

## What the app uses from PriceLabs

PriceLabs' Customer API ([overview](https://developers.pricelabs.co/customer-api/api-reference/overview)):

| Endpoint | Used for |
|----------|----------|
| `GET /v1/listings` ([docs](https://developers.pricelabs.co/customer-api/api-reference/customer-api/listings/all-listings.md)) | Villas: name, bedrooms, city, group/subgroup, PMS name |
| `GET /v1/reservation_data` ([docs](https://developers.pricelabs.co/customer-api/api-reference/endpoints/reservations/get-reservations)) | Reservations per PMS, paged with `limit`/`offset` until `next_page` is false |

Authentication is the `X-API-Key` header. The key is created in PriceLabs under account
settings; see [Enable the API](https://developers.pricelabs.co/customer-api/api-reference/enable-the-api).
Reservation data may need the account owner's key. A 403 from PriceLabs is reported that way
on the Data sync page.

PriceLabs does not publish rate limits. The client retries on 429 and 5xx errors with backoff,
and honours `Retry-After`.

## Field mapping

| App field | PriceLabs field | Notes |
|-----------|-----------------|-------|
| Villa name, bedrooms, city | `name`, `no_of_bedrooms`, `city_name` | Studios (0 bedrooms) count as 1 |
| Villa area | `subgroup`, else `group` | **Not a PriceLabs concept.** Set listing groups in PriceLabs to match your areas, or villas show "Unassigned" |
| Villa go-live date | – | Not provided. New villas start on the sync's as-of date |
| Reservation id | `reservation_id` | Used to update instead of duplicate |
| Check-in / check-out / nights | `check_in`, `check_out`, `no_of_days` | Rejected if nights don't match the dates |
| Status | `booking_status` | `booked` → confirmed, `cancelled` → cancelled; `blocked` / `available` are skipped |
| Booking date | `booked_date` | Needed for lead time and pace; rows without it are rejected |
| Cancellation date | `cancelled_on` | Falls back to the booking date when missing |
| Revenue | `rental_revenue` | Rows with `"NA"` (PMS did not send revenue) are rejected |
| Currency | `currency` | Only IDR is accepted for now |
| Source | `booking_channel` | Normalized (e.g. `bookingcom` → Booking.com). "Unknown" if the PMS doesn't send it |
| Guest country | – | **Not available from PriceLabs.** New bookings show "Unknown". Needs a PMS feed |

Code: `src/server/integrations/pricelabs/` (`types.ts` schemas, `mapper.ts` validation, `sync.ts`).

## How a sync works

1. Refuses to start if another sync is running (15-minute stale guard).
2. Fetches all listings, then all reservations per PMS (from 2024-01-01 to a year ahead).
   Everything is fetched **before** writing, so a network failure never leaves a half-import.
3. In one database transaction:
   - validates every row;
   - inserts new villas and reservations, and updates changed ones;
   - skips unchanged rows and blocks;
   - rejects invalid rows with a reason.
4. Logs the run in `sync_runs`, writes an audit entry, and refreshes the dashboard cache.

Rejected rows don't stop the sync (status **partial**). The first 50 reasons are shown on the
Data sync page so they can be fixed at the source. Running the sync twice changes nothing the
second time.

## Scheduling

Call the scheduled endpoint from any scheduler, e.g. hourly:

```bash
curl -X POST https://your-host/api/integrations/pricelabs/scheduled \
  -H "Authorization: Bearer $CRON_SECRET"
```

## Going-live checklist

1. Set `PRICELABS_API_KEY` (account owner key) on the server and restart.
2. On **Data sync**, run a sync as Super Admin. Then check:
   - listing and reservation counts match PriceLabs;
   - rejected rows: the most likely causes are revenue "NA" or a missing booking date. Fix them in the PMS;
   - areas: set listing groups/subgroups in PriceLabs if villas show "Unassigned".
3. Compare one month's revenue and room nights on the dashboard with the PMS.
4. Decide what to do with the demo data: start with an empty database (delete `.data/` or use
   a new `DATABASE_URL`) so dummy villas are not mixed with real ones.
5. Change "today" from the fixed `DATA_AS_OF` to the current date (see README, Remaining work).
6. Set `CRON_SECRET` and schedule the sync.

Things to verify with a real account, because PriceLabs' docs don't fully specify them:

- whether `offset` advances by rows or by pages (the client assumes rows, and stops on an empty page);
- date formats of `booked_date` and `cancelled_on` (the client accepts `YYYY-MM-DD` with or without a time);
- whether `rental_revenue` includes cleaning fees for your PMS.
