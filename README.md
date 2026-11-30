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
