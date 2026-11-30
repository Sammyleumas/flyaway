# FLYAWAY

Global aviation intelligence and flight discovery: flight search, schedules, flight status, airports, airlines, saved flights and alerts.

**Stack:** React 18 · TypeScript · Vite · Tailwind CSS · Supabase (Postgres, Auth, Edge Functions) · Vercel

## Architecture

```
Browser (React) ──supabase.functions.invoke──▶ Edge Functions ──Subscription-Key──▶ OAG Flight Info API v2
        │                                          │
        └──── Supabase JS (RLS) ────▶ Postgres ◀───┘ (service role: usage logs, search history)
```

- The OAG key exists **only** as the Edge Function secret `OAG_SUBSCRIPTION_KEY`.
- `supabase/functions/_shared/flight.ts` — validation, OAG query building, cursor safety and a defensive response normaliser shared by the server, the UI types and the tests.
- `flight-search` — `GET /flight-instances/` with `DepartureAirport`, `ArrivalAirport`, `DepartureDateTime`, `CarrierCode`, `FlightNumber`, `CodeType=IATA`, `Content=Status`, `Limit`, `version=v2`. Pagination follows the `paging.next` URL returned by OAG (only `https://api.oag.com/flight-instances*` URLs are accepted).
- `flight-details` — `GET /flight-instances/{DepartureDate}/{ScheduleInstanceKey}`.
- Every OAG call is written to `api_usage_logs` (status, latency, error code).
- Schedules/status, fares and live aircraft positions are separate services. Only OAG is connected; the UI states this and never estimates prices or positions.

## Setup

```bash
npm install
cp .env.example .env.local          # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
supabase link --project-ref <ref>
supabase db push                    # schema + RLS
psql "$DATABASE_URL" -f supabase/seed.sql   # airport/airline directory
supabase secrets set OAG_SUBSCRIPTION_KEY=<key>
supabase functions deploy flight-search flight-details
npm run dev
```

Make an admin: `update profiles set role='admin' where id='<user uuid>';`

Deploy the frontend on Vercel (framework: Vite; `vercel.json` adds the SPA rewrite) with the two `VITE_` variables.

## Scripts

`npm run dev` · `npm run build` · `npm test` · `npm run lint` · `npx vite-node scripts/gen-seed.ts` (regenerate seed.sql)
