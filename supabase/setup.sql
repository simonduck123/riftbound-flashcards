-- Riftbound Flashcards: per-user review progress.
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste > Run.

create table if not exists public.card_progress (
  user_id       uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  card_key      text    not null,          -- "Name|Subtitle|Type"
  ease          real    not null,          -- SM-2 ease factor
  interval_days integer not null,          -- current gap between reviews
  reps          integer not null,          -- successful reviews in a row
  due_day       integer not null,          -- day number the card is next due
  updated_at    bigint  not null,          -- when it was last rated (ms since 1970)
  primary key (user_id, card_key)
);

-- Row-level security: each signed-in user can only see and change their own rows.
alter table public.card_progress enable row level security;

drop policy if exists "read own progress"   on public.card_progress;
drop policy if exists "insert own progress" on public.card_progress;
drop policy if exists "update own progress" on public.card_progress;
drop policy if exists "delete own progress" on public.card_progress;

create policy "read own progress"   on public.card_progress for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "insert own progress" on public.card_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "update own progress" on public.card_progress for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own progress" on public.card_progress for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.card_progress to authenticated;
revoke all on public.card_progress from anon;
