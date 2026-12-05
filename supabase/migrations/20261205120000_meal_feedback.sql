-- Meal feedback: what the user thought of dinners, so later plans can bring
-- back the ones they loved and steer away from the rest.
--
-- Both tables key on the dinner's title rather than a planned_meals row:
-- planning a week again deletes its rows, and a loved dinner planned again
-- later should still show as loved.

-- Whether they'd make a dinner again. One verdict per title; clearing it
-- deletes the row.
create table public.meal_ratings (
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  rating text not null check (rating in ('loved', 'disliked')),
  -- The theme it was planned under, so loved cuisines come up more often.
  cuisine text check (char_length(cuisine) <= 40),
  rated_at timestamptz not null default now(),
  primary key (user_id, title)
);

-- Dinners swapped out of a plan, and why.
create table public.meal_swaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  reason text not null check (reason in ('not-in-mood', 'too-similar', 'too-long', 'ingredient')),
  swapped_at timestamptz not null default now()
);

create index meal_swaps_user_id_swapped_at_idx on public.meal_swaps (user_id, swapped_at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.meal_ratings enable row level security;
alter table public.meal_swaps enable row level security;

create policy "Users can read their own meal ratings"
  on public.meal_ratings for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can rate meals for themselves"
  on public.meal_ratings for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can change their own meal ratings"
  on public.meal_ratings for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can clear their own meal ratings"
  on public.meal_ratings for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can read their own meal swaps"
  on public.meal_swaps for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can record their own meal swaps"
  on public.meal_swaps for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- Rating saves with an upsert, which needs insert and update on every column
-- it sends. Swaps are a log: added, never edited.
revoke all on public.meal_ratings from anon, authenticated;
grant select, delete on public.meal_ratings to authenticated;
grant insert (user_id, title, rating, cuisine, rated_at) on public.meal_ratings to authenticated;
grant update (user_id, title, rating, cuisine, rated_at) on public.meal_ratings to authenticated;

revoke all on public.meal_swaps from anon, authenticated;
grant select on public.meal_swaps to authenticated;
grant insert (user_id, title, reason) on public.meal_swaps to authenticated;
