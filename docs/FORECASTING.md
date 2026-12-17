# Forecasting

The app produces one **monthly portfolio forecast** at a time: room nights (RNS), ADR, revenue,
reservations (RSV) and occupancy (OCC) for the upcoming month. The system forecast is calculated
by a transparent formula. People can then adjust it, review it and approve it. Every number in
the chain stays visible: Actual, OTB, System, Adjusted and Approved are never merged.

Code: `src/server/forecast/engine.ts` (pure calculation) and `src/server/forecast/service.ts`
(workflow and permissions).

## The numbers on a forecast page

| Column | Meaning | Changes? |
|--------|---------|----------|
| **OTB** (on the books) | What was already booked on the as-of date for nights in the month | Frozen at generation |
| **System** | The formula's forecast (revision 1) | Never; stored once |
| **Current** | The latest revision: system, adjustment or override | Each change is a new revision |
| **Approved** | The revision an approver signed off | Only by approving again |
| **Actual** | What really happened, from reservations (partial while the month runs) | Live |

## Method "pickup-seasonal-v1"

Inputs come only from bookings known on the **as-of date**. Bookings made later, and
cancellations, are handled as they stood on that date.

1. **On the books (OTB):** room nights and revenue already booked for the target month.
2. **Pickup:** how much a month typically grows between the same number of days before it
   starts (lead days) and its end. It is measured on two references:
   - the same month last year;
   - the last 3 completed months, pooled.

   Pickup = the average of the two, kept between 1 and 4.
   **Forecast A = OTB nights × pickup.**
3. **Seasonal baseline:** last year's occupancy for the month × this year's occupancy trend.
   The trend is the last 3 months vs the same months a year earlier, capped to 0.85–1.20.
   **Forecast B = that occupancy × bookable nights.**
4. **Room nights = 60% × A + 40% × B**, never below OTB nights and never above bookable nights.
   Without last year's data it falls back to the recent occupancy. Without any baseline it uses A alone.
5. **ADR = 50% × OTB ADR + 50% × (last year's ADR × ADR trend)**. The ADR trend is capped to 0.90–1.20.
6. **Revenue = room nights × ADR**, never below the revenue already booked.
7. **Reservations = room nights ÷ average stay length** (from last year and recent months),
   never below the reservations already booked.
8. **OCC = room nights ÷ bookable nights.**

All inputs and intermediate values are stored with the forecast (`forecasts.inputs`) and shown
on the forecast page under "How the system forecast was calculated", so anyone can redo the maths.

### Worked example: December 2026 (demo data, as of 9 Nov 2026, 22 lead days)

| Step | Value |
|------|-------|
| OTB | 833 nights, Rp 4.94 bn, 257 reservations, ADR Rp 5,935,240 |
| Pickup, Dec 2025 | 1,292 final ÷ 649 at 22 days out = 1.991 |
| Pickup, Aug–Oct 2026 | 4,532 ÷ 2,137 = 2.121 |
| Pickup used | (1.991 + 2.121) ÷ 2 = **2.056** → A = 833 × 2.056 = **1,712** |
| Seasonal occupancy | 66.15% (Dec 2025) × 1.086 trend = 71.84% → B = 71.84% × 2,232 = **1,604** |
| Room nights | 0.6 × 1,712 + 0.4 × 1,604 = **1,669** (OCC 74.8%) |
| ADR | 0.5 × 5,935,240 + 0.5 × (5,840,265 × 1.003) = **Rp 5,897,627** |
| Revenue | 1,669 × 5,897,627 = **Rp 9.84 bn** |
| Reservations | 1,669 ÷ 3.08 nights average stay = **543** |

### Accuracy check (backtest)

The forecast page re-runs the method for the last 6 completed months, using only the bookings
known 22 days before each month started, and compares the result with the actuals. On the demo
data, revenue errors are between −6.3% and +4.4%. This shows how far to trust the system number;
it is not a guarantee.

### Limits of the method

- One portfolio-level forecast. Villa or area forecasts would need more history per segment.
- It does not know about events, new villas without history, or price changes after the as-of
  date. That is what adjustments with a reason are for.
- Bookable nights do not subtract owner blocks (see [METRICS.md](METRICS.md)).

## Workflow

```
generate ─▶ DRAFT ──submit──▶ UNDER REVIEW ──approve──▶ APPROVED ──override──▶ OVERRIDDEN
              ▲  adjust            │ return (with note)                           │ submit
              └────────────────────┘                                 UNDER REVIEW ◀┘
```

| Action | Who | Rules |
|--------|-----|-------|
| Generate | Analyst, Admin, Super Admin | Upcoming month only; one forecast per month |
| Adjust | Analyst+ | Drafts only. Reason of 10+ characters required. Creates a new revision |
| Submit for review | Analyst+ | From Draft or Overridden |
| Approve | Admin, Super Admin | Under Review only. **You cannot approve a forecast you submitted** (Super Admin excepted) |
| Return to draft | Admin, Super Admin | Under Review only. A note is required |
| Override | Admin, Super Admin | Approved only. Reason required. The approved revision is kept and still shown |
| Comment | Analyst+ | Any status |
| View | Everyone with all-area access | Area-limited users cannot open portfolio forecasts |

Every action is recorded three times:

- as a **revision**, when values change: who, when, reason, values;
- as a **timeline event**: status from → to, with the note;
- in the **audit log**.

Nothing is deleted or overwritten.

**Concurrent edits:** every change carries the revision the user was looking at. If someone
changed the forecast in the meantime, the change is refused (HTTP 409) and the user is asked to
reload. Nothing is silently overwritten.

## Demo forecasts

The seed creates four forecasts. Each was generated 22 days before its month, with only the
bookings known then:

| Month | Path | Status |
|-------|------|--------|
| Sep 2026 | adjusted → submitted → approved | Approved |
| Oct 2026 | approved as generated | Approved |
| Nov 2026 | adjusted → returned → adjusted → approved → overridden | Overridden |
| Dec 2026 | adjusted → submitted | Under Review |

January 2027 (the upcoming month) can be generated from the Forecast page.
