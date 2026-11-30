# FLYAWAY

Global aviation intelligence and flight discovery: flight search, schedules, flight status, airports and airlines.

**Stack:** React 18 · TypeScript · Vite · Tailwind CSS · Vercel (static hosting + Serverless Functions) · browser localStorage.
No database and no managed backend platform.

## Architecture

```
Browser (React SPA) ──GET /api/flights, /api/flight──▶ Vercel Functions ──Subscription-Key──▶ OAG Flight Info API v2
        │                                                 (validate · rate-limit · normalise · CDN cache 60s)
        └── localStorage: saved flights, watched routes, recent searches (this device only)
```

| Path | Role |
|---|---|
| `api/flights.ts` | `GET /api/flights?from=LOS&to=LHR&date=2026-11-30` (or `carrier`+`flightNumber`, or `cursor`) |
| `api/flight.ts` | `GET /api/flight?date=…&key=<ScheduleInstanceKey>` → OAG `/flight-instances/{DepartureDate}/{ScheduleInstanceKey}` |
| `server/` | OAG client (key from `OAG_API_KEY`), error mapping, rate limiter, handlers (unit-tested) |
| `shared/flight.ts` | Validation, OAG query building, cursor allow-list, defensive response normaliser, shared types |
| `src/` | UI. `src/lib/storage.ts` + `src/lib/history.ts` are the only persistence |

### OAG integration
- Query: `DepartureDateTime`, `DepartureAirport`, `ArrivalAirport`, `CarrierCode`, `FlightNumber`, `CodeType=IATA`, `Content=Status`, `Limit`, `version=v2`; header `Subscription-Key`.
- **Pagination:** OAG returns `paging.next` / `paging.previous` as complete URLs (Flight Info uses `After=`, Schedules uses `cursor=`). They are passed back as an opaque `cursor` and followed verbatim. Only `https://api.oag.com/flight-instances` and `/flights` URLs are accepted, so the API route cannot be used as an open proxy or leak the key. `totalCount` / `totalPages` are surfaced when present.
- **Errors:** 401/403 → `unauthorized`, 429 → `rate_limited` (forwarding `Retry-After`), 404 → `not_found`, network failure → `upstream_unavailable`, unexpected JSON → `invalid_response`. The UI shows these states and never substitutes data.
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
echo "OAG_API_KEY=your-key" > .env.local   # server-only; never prefix with VITE_
npm run dev                                 # Vite also serves /api/* via the same handlers
```
`vercel dev` works too.

## Deploy (Vercel)
1. Import the repo (framework preset: Vite).
2. Settings → Environment Variables: `OAG_API_KEY` (and optionally `RATE_LIMIT_PER_MINUTE`).
3. Deploy. `vercel.json` routes non-`/api` paths to the SPA and sets security headers.

## Scripts
`npm run dev` · `npm run build` · `npm test` · `npm run typecheck` · `npm run lint`
