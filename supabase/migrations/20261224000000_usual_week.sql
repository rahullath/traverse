-- The usual week: anchors that repeat on the same weekdays, and changes to
-- one day (moved, shorter, not happening, or the kind of day it is).
-- Times are wall-clock HH:MM in the user's own time zone; the device turns
-- them into instants, because the server runs on UTC.

create table if not exists public.usual_anchors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  weekdays smallint[] not null check (array_length(weekdays, 1) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  minutes integer not null check (minutes between 5 and 960),
  anchor_type text not null default 'other' check (anchor_type in ('class','seminar','workshop','appointment','other')),
  location_label text check (location_label is null or char_length(location_label) <= 120),
  travel_minutes integer not null default 0 check (travel_minutes between 0 and 480),
  max_late_minutes integer not null default 5 check (max_late_minutes between 0 and 120),
  -- Soft: something to get out of the house for. No "late" advice.
  soft boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists usual_anchors_user on public.usual_anchors(user_id);

create table if not exists public.day_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  on_date date not null,
  -- Null: a change to the whole day (its kind).
  usual_anchor_id uuid references public.usual_anchors(id) on delete cascade,
  cancelled boolean not null default false,
  start_time text check (start_time is null or start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  minutes integer check (minutes is null or minutes between 5 and 960),
  day_kind text check (day_kind is null or day_kind in ('work','off','rest')),
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, on_date, usual_anchor_id)
);
create index if not exists day_changes_user_date on public.day_changes(user_id, on_date);

alter table public.usual_anchors enable row level security;
alter table public.day_changes enable row level security;

drop policy if exists "own usual anchors" on public.usual_anchors;
create policy "own usual anchors" on public.usual_anchors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own day changes" on public.day_changes;
create policy "own day changes" on public.day_changes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A planned anchor remembers which usual anchor it came from.
alter table public.manual_anchors
  add column if not exists usual_anchor_id uuid references public.usual_anchors(id) on delete set null;
