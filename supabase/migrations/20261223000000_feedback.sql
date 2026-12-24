-- Feedback from anyone, signed in or not. Write-only from the app: there is
-- no select policy, so only the project owner (dashboard / service role)
-- can read it. A deleted account leaves its feedback, unlinked.
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('idea', 'problem', 'kind_words', 'other')),
  message text not null check (char_length(message) between 1 and 2000),
  page text check (char_length(page) <= 200),
  contact text check (char_length(contact) <= 200)
);

alter table public.feedback enable row level security;

drop policy if exists "anyone can send feedback" on public.feedback;
create policy "anyone can send feedback" on public.feedback
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());

grant insert on public.feedback to anon, authenticated;
