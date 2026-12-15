-- Run this once in Supabase Dashboard → SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  event_date date not null,
  name text not null,
  phone text not null,
  event_type text not null check (event_type in ('wedding', 'reception', 'family', 'cultural', 'corporate', 'goat_feast', 'other')),
  description text not null,
  status text not null default 'reserved' check (status in ('reserved', 'confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keep this constraint updated for projects where the table already exists.
alter table public.bookings drop constraint if exists bookings_event_type_check;
alter table public.bookings add constraint bookings_event_type_check
  check (event_type in ('wedding', 'reception', 'family', 'cultural', 'corporate', 'goat_feast', 'other'));

-- A reservation blocks the whole date until an admin cancels it.
create unique index if not exists bookings_one_active_booking_per_date
  on public.bookings (event_date)
  where status <> 'cancelled';

alter table public.bookings enable row level security;
-- The app accesses this table through its server API using the secret key.
-- Do not create public policies for booking data.
