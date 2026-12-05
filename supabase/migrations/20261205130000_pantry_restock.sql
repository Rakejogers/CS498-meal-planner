-- Restocking the pantry without typing every item: groceries that arrive, a
-- kitchen described in a sentence, or a photo of the fridge.
--
-- 1. Pantry items remember their store aisle so the pantry page can group them.
-- 2. Grocery trips record what the user bought (a Kroger cart, or a trip to the
--    store) until they confirm it made it home. Confirming adds it to the pantry.
-- 3. stock_pantry writes many pantry items at once, merging by normalized name,
--    and settles a grocery trip in the same transaction so it can't be added twice.

-- ---------------------------------------------------------------------------
-- Pantry aisles
-- ---------------------------------------------------------------------------

-- Same list as AISLES in lib/meal-plan.ts. Existing items read as "other".
alter table public.pantry_items
  add column aisle text not null default 'other'
    check (aisle in (
      'produce', 'meat-seafood', 'dairy-eggs', 'bakery', 'pantry', 'spices', 'frozen', 'other'
    ));

grant insert (aisle) on public.pantry_items to authenticated;
grant update (aisle) on public.pantry_items to authenticated;

-- ---------------------------------------------------------------------------
-- Grocery trips
-- ---------------------------------------------------------------------------

create table public.grocery_trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The plan they shopped for. Replanning the week deletes it, but the
  -- groceries were still bought, so the trip stays.
  meal_plan_id uuid references public.meal_plans (id) on delete set null,
  -- "kroger" when the app filled their Kroger cart, "store" when they shopped themselves.
  source text not null check (source in ('kroger', 'store')),
  -- `[{ name, quantity, unit, aisle, product }]`, checked by lib/restock.ts.
  items jsonb not null
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 80),
  -- Pending until they confirm the groceries arrived (stocked) or say they didn't buy them.
  status text not null default 'pending' check (status in ('pending', 'stocked', 'dismissed')),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index grocery_trips_user_pending_idx
  on public.grocery_trips (user_id, created_at)
  where status = 'pending';

alter table public.grocery_trips enable row level security;

create policy "Users can read their own grocery trips"
  on public.grocery_trips for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can record their own grocery trips"
  on public.grocery_trips for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (meal_plan_id is null or exists (
      select 1 from public.meal_plans
      where id = meal_plan_id and user_id = (select auth.uid())
    ))
  );

-- Only a pending trip can change, so a stocked one can't be reopened and added again.
create policy "Users can settle their own pending grocery trips"
  on public.grocery_trips for update to authenticated
  using ((select auth.uid()) = user_id and status = 'pending')
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own grocery trips"
  on public.grocery_trips for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.grocery_trips from anon, authenticated;
grant select, delete on public.grocery_trips to authenticated;
grant insert (user_id, meal_plan_id, source, items) on public.grocery_trips to authenticated;
grant update (status, settled_at) on public.grocery_trips to authenticated;

-- ---------------------------------------------------------------------------
-- Stocking the pantry
-- ---------------------------------------------------------------------------

-- Writes the signed-in user's pantry items: each one updates the item with the
-- same normalized name (trimmed, lowercase, single spaces) or adds a new one.
-- The app works out the final amounts and dates (lib/restock.ts); this only
-- saves them. With `p_trip_id`, it also marks that pending trip stocked, and
-- fails if the trip was already handled. Runs as the caller, so RLS and grants apply.
create function public.stock_pantry(p_items jsonb, p_trip_id uuid default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  item jsonb;
begin
  if p_trip_id is not null then
    update public.grocery_trips
    set status = 'stocked', settled_at = now()
    where id = p_trip_id and user_id = (select auth.uid()) and status = 'pending';
    if not found then
      raise exception 'That grocery trip was already handled' using errcode = 'P0002';
    end if;
  end if;

  for item in select value from jsonb_array_elements(p_items) loop
    update public.pantry_items
    set
      state = item ->> 'state',
      quantity = (item ->> 'quantity')::numeric,
      unit = item ->> 'unit',
      aisle = item ->> 'aisle',
      bought_on = (item ->> 'bought_on')::date,
      opened_on = (item ->> 'opened_on')::date,
      expires_on = (item ->> 'expires_on')::date
    where user_id = (select auth.uid())
      and lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))
        = lower(regexp_replace(btrim(item ->> 'name'), '\s+', ' ', 'g'));

    if not found then
      insert into public.pantry_items
        (user_id, name, state, quantity, unit, aisle, bought_on, opened_on, expires_on)
      values (
        (select auth.uid()),
        item ->> 'name',
        item ->> 'state',
        (item ->> 'quantity')::numeric,
        item ->> 'unit',
        item ->> 'aisle',
        (item ->> 'bought_on')::date,
        (item ->> 'opened_on')::date,
        (item ->> 'expires_on')::date
      );
    end if;
  end loop;
end;
$$;

revoke all on function public.stock_pantry(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.stock_pantry(jsonb, uuid) to authenticated;
