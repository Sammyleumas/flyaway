# FLYAWAY

Global aviation intelligence and flight discovery: flight search, schedules, flight status, airports and airlines.

**Stack:** React 18 · TypeScript · Vite · Tailwind CSS · Vercel (static hosting + Serverless Functions) · browser localStorage.
No database and no managed backend platform.

## Architecture

```
Browser (React SPA) ──GET /api/flights/search, /api/flight──▶ Vercel Functions ──Subscription-Key──▶ OAG Flight Info API v2
        │                                                 (validate · rate-limit · normalise · CDN cache 60s)
        └── localStorage: saved flights, watched routes, recent searches (this device only)
```

| Path | Role |
|---|---|
| `api/flights/search.ts` | `GET /api/flights/search?origin=LOS&destination=LHR&date=2026-11-30` (or `carrier`+`flightNumber`, or `cursor`). `api/flights.ts` is a legacy alias. |
| `api/flights/details.ts`, `api/flights/status.ts` | Single-flight lookup via OAG `/flight-instances/{DepartureDate}/{ScheduleInstanceKey}`; `status` uses a short cache (`OAG_STATUS_CACHE_SECONDS`) for manual refresh. `api/flight.ts` is a legacy alias. |
| `api/flight.ts` | `GET /api/flight?date=…&key=<ScheduleInstanceKey>` → OAG `/flight-instances/{DepartureDate}/{ScheduleInstanceKey}` |
| `server/` | OAG client (key from `OAG_API_KEY`), safe error mapping, rate limiter, short cache + request merging, handlers (unit-tested) |
| `shared/flight.ts` | Validation, OAG query building, cursor allow-list, defensive response normaliser, shared types |
| `src/` | UI. `src/lib/storage.ts` + `src/lib/history.ts` are the only persistence |

### OAG integration
- Query: `DepartureDateTime`, `DepartureAirport`, `ArrivalAirport`, `CarrierCode`, `FlightNumber`, `CodeType=IATA`, `Content=Status`, `Limit`, `version=v2`; header `Subscription-Key`.
- **Pagination:** OAG returns `paging.next` / `paging.previous` as complete URLs (Flight Info uses `After=`, Schedules uses `cursor=`). They are passed back as an opaque `cursor` and followed verbatim. Only `https://api.oag.com/flight-instances` and `/flights` URLs are accepted, so the API route cannot be used as an open proxy or leak the key. `totalCount` / `totalPages` are surfaced when present.
- **Errors:** 401/403 → `unauthorized` ("Flight data service authentication failed."), 429 → `rate_limited` (forwarding `Retry-After`), 404 → `not_found`, timeout → `timeout` (504), network failure → `upstream_unavailable`, unexpected JSON → `invalid_response`. Upstream bodies, headers and exception text are never forwarded or logged. The UI never substitutes data.
- **Caching:** successful responses are cached per instance and at the CDN for `OAG_CACHE_TTL_SECONDS` (default 60, max 300). Set it to `0` if your OAG licence doesn't permit caching. Identical requests that arrive at the same time share one upstream call. Cached results keep their original `fetchedAt` time.
- **Rate-limit protection:** per-IP sliding window (`RATE_LIMIT_PER_MINUTE`, default 30) plus 60s CDN caching of successful responses. The limiter runs per function instance; for a global limit, add a Vercel Firewall rate-limit rule.
- **No permanent flight storage:** responses aren't stored server-side. Saved flights keep identifiers plus a scheduled-time snapshot, are re-fetched for status, and are pruned 7 days after departure.
- **Usage logging:** one JSON line per OAG call (`evt: "oag_call"`) in Vercel runtime logs.

## Requires additional services (deliberately not built)
| Feature | Needs |
|---|---|
| Accounts, sign-in, cross-device sync | Identity provider + persistent storage |
| Delay / gate-change notifications | Scheduled jobs + push/email delivery + storage |
| Price comparison & price alerts | Fares provider (OAG has no fares) + scheduled jobs |
| Admin usage analytics dashboard | Persistent log storage / log drain |
| Live aircraft map | ADS-B / positional data provider |

## Run locally
```bash
npm install
cp .env.example .env.local && edit OAG_API_KEY   # server-only; never prefix with VITE_
npm run dev                                 # Vite also serves /api/* via the same handlers
```
`vercel dev` works too.

## Deploy (Vercel)
1. Import the repo (framework preset: Vite).
2. Settings → Environment Variables: add `OAG_API_KEY` for Production, Preview and Development. `RATE_LIMIT_PER_MINUTE`, `OAG_CACHE_TTL_SECONDS` and `OAG_TIMEOUT_MS` are optional. Redeploy after changing them.
3. Deploy. `vercel.json` routes non-`/api` paths to the SPA and sets security headers.

## Scripts
`npm run dev` · `npm run build` · `npm test` · `npm run typecheck` · `npm run lint`

## Verifying against live OAG
With `OAG_API_KEY` set, run `npm run dev` and open
`http://localhost:5173/api/flights/search?origin=LOS&destination=LHR&date=2026-11-30`.
- 200 with `flights[]`: integration verified. Check a few fields against the record; the normaliser handles v1/v2 field-name variants defensively.
- `unauthorized`: key invalid, or the subscription lacks Flight Info airport search.
- `invalid_response`: OAG's response shape differs from what's expected. Share one response (with the key removed) so the normaliser can be updated.

## Flight details and monitoring (Phase 4)
- `/flight/:date/:key` shows the identity header, status, journey timeline, departure and arrival airport sections (scheduled, estimated and actual times in separate rows) and flight metadata. Fields the provider doesn't supply say "Not available from the current data provider."
- **Manual refresh only.** No automatic polling. A client cooldown (`VITE_STATUS_REFRESH_COOLDOWN_SECONDS`, default 30s, 60s after a rate limit), one request at a time, and the last good data is kept if a refresh fails.
- Preview screenshots in `docs/preview/` use a **synthetic fixture** (fictional carrier ZZ) and are labelled DEMO. They are not real flights.

## Live aircraft tracking (Phase 5)
`/live` is a MapLibre GL map (BSD-3) with an offline Natural Earth basemap. Set `VITE_MAP_STYLE_URL` for a detailed basemap.

| Route | Purpose |
|---|---|
| `GET /api/tracking/aircraft?lamin&lomin&lamax&lomax` | Positions in the viewport. The box is snapped to a 2° grid so nearby viewports share cache entries. |
| `GET /api/tracking/aircraft/:icao24` | One aircraft by ICAO24 address |
| `GET /api/tracking/flight?flight=BA75` | Flight number → ICAO callsign (BA→BAW, from the airline directory) → aircraft broadcasting it. Several matches are returned as a list. |
| `GET /api/tracking/track?icao24=` | Provider track history (OpenSky `/tracks/all`, documented as experimental) |

- **Provider:** OpenSky Network REST API (`/api/states/all`) through the `TrackingProvider` interface (`server/tracking/types.ts`). Add a provider by implementing it; the frontend doesn't change.
- **Auth:** OAuth2 client credentials (`OPENSKY_CLIENT_ID` / `OPENSKY_CLIENT_SECRET`), with the token cached in memory. Anonymous access if unset.
- **Limits:** per OpenSky's docs, credits are charged per request and scale with area (a global query costs 4). Default accounts get 4,000 credits/day; anonymous access gets fewer. Exhaustion returns 429 with `X-Rate-Limit-Retry-After-Seconds`, which FLYAWAY forwards and uses for back-off. Use is non-commercial unless licensed by OpenSky.
- **Accuracy rules:**
  - Positions come only from the provider, and invalid or missing coordinates are dropped.
  - Missing values stay null ("Not available"); a reported zero stays zero.
  - Markers rotate only by reported track. Aircraft without one show as a dot.
  - "Live position" means a provider position ≤ 60 s old. Older positions say "Last reported position", and anything over 15 min is marked stale.
  - Airline and route airports are shown only when linked from a flight-number search or an OAG schedule, never guessed from a callsign.
  - A dashed great-circle line is a *simplified* route. The solid line is the provider's track history.
- **Demo mode:** `TRACKING_PROVIDER=demo` serves synthetic `DEMO###` aircraft with a persistent DEMO banner. It's off by default.

## Fares & booking links (Ignav)
- `GET /api/fares/search?origin=LOS&destination=LHR&date=YYYY-MM-DD[&return=][&adults=1][&cabin=economy][&maxStops=0|1|2]` → Ignav `POST /api/fares/one-way` or `/round-trip`
- `GET /api/fares/booking-links?id=<ignav_id>` → Ignav `POST /api/fares/booking-links` (sends only `ignav_id`)
- **Auth:** `IGNAV_API_KEY`, sent as `X-Api-Key`, server-side only. Outbound requests go only to `https://ignav.com/api`.
- **Billing:** each Ignav request is billed after the free tier, so identical searches are cached for `FARES_CACHE_SECONDS` (default 120) and limited per client to `FARES_RATE_LIMIT_PER_MINUTE` (default 10).
- **Errors:** Ignav 400/401/402/403/404/424/429 are mapped to fixed messages, and provider bodies are never forwarded.
- **Prices:** shown only as returned. An itinerary without a price says "Price unavailable", and the booking site confirms the final price. Booking links must be `https`.
- **Schema:** taken from Ignav's published skill docs, because ignav.com wasn't reachable during development. Price and time parsing is defensive; verify it against the first live response.

## Phase 6 — fare search & comparison (Ignav)
| FLYAWAY route | Ignav endpoint |
|---|---|
| `GET /api/fares/one-way` | `POST /api/fares/one-way` |
| `GET /api/fares/round-trip` | `POST /api/fares/round-trip` |
| `GET /api/fares/search` | either, depending on whether `return` is set |
| `GET /api/fares/price-details?id=` | `POST /api/fares/booking-links` (re-confirms the itinerary; 404 = expired) |
| `GET /api/airports?q=` | `GET /api/airports` (autocomplete fallback after the bundled directory) |

FLYAWAY names fares routes `/api/fares/*` because `/api/flights/*` already serves OAG schedules.

- **Passengers:** `adults`, `children`, `infantsInSeat`, `infantsOnLap` (max 9; lap infants ≤ adults). Cabin is `economy`, `premium_economy`, `business` or `first`.
- **Prices:** shown with Ignav's `price.status` (verified or unverified) in the provider's currency, never converted. Zero-amount placeholders are dropped. Bags appear only when Ignav sends `bags`. Fare breakdown, fare rules and validity aren't in Ignav's documented response, so they show "Not provided".
- **Booking:** links must be `https` with a public hostname and are kept verbatim, provider parameters included. A dialog says you're leaving FLYAWAY before the link opens in a new tab (`noopener noreferrer`). Grouped booking options are shown as separate bookings.
- **Comparison:**
  - Sorts: Recommended (60% price, 30% duration, 10% stops, within the returned set), Cheapest, Fastest, Earliest and Latest departure.
  - Filters: stops, max price, airlines, departure and arrival time, and cabin. Each filter appears only when the returned data supports it.
- **Preferences:** the last airports, cabin and passenger mix are remembered in localStorage. No credentials or personal data are stored.
