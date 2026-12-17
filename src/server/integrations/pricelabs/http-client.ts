import 'server-only'
import { listingsResponseSchema, reservationsPageSchema, type PriceLabsClient, type ReservationQuery } from './types'

/**
 * Live PriceLabs client. Server-side only: the API key never reaches the browser.
 * - Auth: X-API-Key header.
 * - Pagination: limit/offset until next_page is false (offset advanced by `limit`; PriceLabs'
 *   docs don't state the step explicitly, so we also stop on an empty page and cap pages).
 * - Rate limits aren't documented: on 429/5xx we retry with exponential backoff, honouring
 *   Retry-After when sent.
 * NOTE: written against the published docs but not yet run against a live account (no key in
 * this environment). Verify with a real key before relying on it; see docs/PRICELABS.md.
 */

const PAGE_SIZE = 500
const MAX_PAGES = 1000
const MAX_RETRIES = 4
const TIMEOUT_MS = 30_000

export class PriceLabsApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export class HttpPriceLabsClient implements PriceLabsClient {
  readonly mode = 'live' as const

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
  ) {}

  private async request(path: string, params: Record<string, string | number>): Promise<unknown> {
    const url = new URL(path, this.baseUrl)
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v))

    for (let attempt = 0; ; attempt += 1) {
      let response: Response
      try {
        response = await fetch(url, {
          headers: { 'X-API-Key': this.apiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          cache: 'no-store',
        })
      } catch (error) {
        if (attempt >= MAX_RETRIES) throw new PriceLabsApiError(0, `Network error calling PriceLabs: ${(error as Error).message}`)
        await sleep(1000 * 2 ** attempt)
        continue
      }

      if (response.ok) return response.json()

      const retryable = response.status === 429 || response.status >= 500
      if (retryable && attempt < MAX_RETRIES) {
        const retryAfter = Number(response.headers.get('retry-after'))
        await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 120) * 1000 : 1000 * 2 ** attempt)
        continue
      }
      // Never include the API key or full response body in errors (they end up in logs).
      const hint = response.status === 401 ? 'invalid API key' : response.status === 403 ? 'this key cannot read reservations (needs the account owner key)' : 'request failed'
      throw new PriceLabsApiError(response.status, `PriceLabs ${path} returned ${response.status}: ${hint}`)
    }
  }

  async getListings(): Promise<unknown[]> {
    return listingsResponseSchema.parse(await this.request('/v1/listings', { skip_hidden: 'true' })).listings
  }

  async *getReservations(query: ReservationQuery): AsyncGenerator<unknown[]> {
    for (let page = 0, offset = 0; page < MAX_PAGES; page += 1, offset += PAGE_SIZE) {
      const body = reservationsPageSchema.parse(
        await this.request('/v1/reservation_data', {
          pms: query.pms,
          start_date: query.startDate,
          end_date: query.endDate,
          limit: PAGE_SIZE,
          offset,
        }),
      )
      if (body.data.length) yield body.data
      if (!body.next_page || body.data.length === 0) return
    }
    throw new PriceLabsApiError(0, `Stopped after ${MAX_PAGES} pages; narrow the date window`)
  }
}
