-- FLYAWAY — foundation schema.
-- Principles:
--  * Live flight data (OAG) is NOT cached permanently. Saved flights store only the
--    identifiers needed to re-query OAG (date + schedule instance key + flight code),
--    plus a small display snapshot flagged with its capture time.
--  * Reference data (airports, airlines) is public read, admin write.
--  * Every user-owned table is protected by RLS keyed on auth.uid().

create extension if not exists "pgcrypto";

-- ---------- profiles / roles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'user' check (role in ('user', 'admin')),
  home_airport_iata text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may edit their own profile but never their own role.
create or replace function public.protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception 'role can only be changed by an admin';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_profile_role();

-- ---------- reference data ----------
create table public.airports (
  iata char(3) primary key check (iata ~ '^[A-Z]{3}$'),
  icao char(4),
  name text not null,
  city text not null,
  country text not null,
  timezone text not null,
  latitude double precision,
  longitude double precision,
  updated_at timestamptz not null default now()
);
create index airports_city_idx on public.airports (lower(city));

create table public.airlines (
  iata char(2) primary key check (iata ~ '^[A-Z0-9]{2}$'),
  icao char(3),
  name text not null,
  country text,
  alliance text,
  logo_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles add constraint profiles_home_airport_fk
  foreign key (home_airport_iata) references public.airports(iata) on delete set null;

-- ---------- user activity ----------
create table public.flight_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  origin_iata char(3),
  destination_iata char(3),
  departure_date date not null,
  return_date date,
  carrier_iata char(2),
  flight_number text,
  passengers smallint check (passengers between 1 and 9),
  cabin text check (cabin in ('economy', 'premium_economy', 'business', 'first')),
  result_count integer,
  created_at timestamptz not null default now()
);
create index flight_searches_user_idx on public.flight_searches (user_id, created_at desc);

create table public.saved_flights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  departure_date date not null,
  schedule_instance_key text,          -- OAG key used to re-fetch live status
  carrier_iata char(2) not null,
  flight_number text not null,
  origin_iata char(3) not null,
  destination_iata char(3) not null,
  scheduled_departure_local text,      -- display snapshot only; refresh from OAG before trusting
  scheduled_arrival_local text,
  snapshot_captured_at timestamptz not null default now(),
  note text,
  created_at timestamptz not null default now(),
  unique (user_id, departure_date, carrier_iata, flight_number)
);
create index saved_flights_user_idx on public.saved_flights (user_id, departure_date);

create table public.price_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  origin_iata char(3) not null references public.airports(iata),
  destination_iata char(3) not null references public.airports(iata),
  departure_date date,
  target_price numeric(10, 2) check (target_price > 0),
  currency char(3) not null default 'USD',
  active boolean not null default true,
  -- Pricing requires a separate fares provider (OAG Flight Info has no fares).
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  check (origin_iata <> destination_iata)
);
create index price_alerts_user_idx on public.price_alerts (user_id) where active;

create table public.flight_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  saved_flight_id uuid references public.saved_flights(id) on delete cascade,
  price_alert_id uuid references public.price_alerts(id) on delete cascade,
  kind text not null check (kind in ('delay', 'cancellation', 'gate_change', 'departure', 'arrival', 'price_drop', 'system')),
  title text not null,
  body text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index flight_notifications_user_idx on public.flight_notifications (user_id, created_at desc);

-- ---------- observability ----------
create table public.api_usage_logs (
  id bigint generated always as identity primary key,
  provider text not null,
  endpoint text not null,
  status_code integer,
  latency_ms integer,
  error_code text,
  user_id uuid references auth.users(id) on delete set null,
  query jsonb,
  created_at timestamptz not null default now()
);
create index api_usage_logs_created_idx on public.api_usage_logs (created_at desc);

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.airports enable row level security;
alter table public.airlines enable row level security;
alter table public.flight_searches enable row level security;
alter table public.saved_flights enable row level security;
alter table public.price_alerts enable row level security;
alter table public.flight_notifications enable row level security;
alter table public.api_usage_logs enable row level security;

create policy "profiles: read own or admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
create policy "profiles: update own" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

create policy "airports: public read" on public.airports for select using (true);
create policy "airports: admin write" on public.airports for all using (public.is_admin()) with check (public.is_admin());
create policy "airlines: public read" on public.airlines for select using (true);
create policy "airlines: admin write" on public.airlines for all using (public.is_admin()) with check (public.is_admin());

create policy "searches: own" on public.flight_searches for select using (user_id = auth.uid() or public.is_admin());
create policy "searches: delete own" on public.flight_searches for delete using (user_id = auth.uid());
-- inserts come from the flight-search Edge Function (service role)

create policy "saved: own all" on public.saved_flights for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "alerts: own all" on public.price_alerts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications: read own" on public.flight_notifications for select using (user_id = auth.uid());
create policy "notifications: mark read" on public.flight_notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "usage: admin read" on public.api_usage_logs for select using (public.is_admin());
-- inserts come from Edge Functions (service role bypasses RLS)

-- Retention: usage logs older than 90 days and search history older than 1 year are pruned.
create or replace function public.prune_old_activity() returns void language sql security definer set search_path = public as $$
  delete from public.api_usage_logs where created_at < now() - interval '90 days';
  delete from public.flight_searches where created_at < now() - interval '365 days';
$$;
