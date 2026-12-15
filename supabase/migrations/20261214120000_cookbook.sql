-- Cookbook: recipes a user keeps, either dinners they planned and liked or
-- recipes they brought in from a link, a photo, or pasted text. Plans bring
-- them back as they are, rather than asking the model to write them again.
--
-- A recipe is written for one dinner at `servings`, like a planned meal that
-- covers one night. Planning scales it to the household and the nights it
-- covers (lib/cookbook.ts).

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Same limits as planned_meals, since a recipe becomes one.
  title text not null check (char_length(title) between 1 and 80),
  summary text not null default '' check (char_length(summary) <= 240),
  total_minutes smallint not null check (total_minutes between 5 and 240),
  servings smallint not null check (servings between 1 and 12),
  ingredients jsonb not null
    check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) between 1 and 30),
  steps jsonb not null
    check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 20),
  cuisine text check (char_length(cuisine) <= 40),
  main_protein text check (char_length(main_protein) <= 40),
  -- Where it came from: a planned dinner, or an import.
  source text not null default 'plan' check (source in ('plan', 'link', 'photo', 'text')),
  source_url text check (char_length(source_url) <= 2000),
  -- A week (its Monday) the user asked for this recipe in. Planning that week
  -- always includes it, even when the week is planned again.
  queued_for date check (queued_for is null or extract(isodow from queued_for) = 1),
  -- Whether plans may bring it back on their own.
  rotate boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Ratings and recent-dinner checks key on titles, so one recipe per title.
  unique (user_id, title)
);

create trigger set_updated_at before update on public.recipes
  for each row execute function public.set_updated_at();

alter table public.recipes enable row level security;

create policy "Users can read their own recipes"
  on public.recipes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can save recipes for themselves"
  on public.recipes for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can change their own recipes"
  on public.recipes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can remove their own recipes"
  on public.recipes for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.recipes from anon, authenticated;
grant select, delete on public.recipes to authenticated;
grant insert (user_id, title, summary, total_minutes, servings, ingredients, steps, cuisine,
  main_protein, source, source_url, queued_for, rotate) on public.recipes to authenticated;
-- The recipe itself isn't edited in place yet: only when and whether it's planned.
grant update (queued_for, rotate) on public.recipes to authenticated;

-- ---------------------------------------------------------------------------
-- Planned dinners remember the recipe they came from
-- ---------------------------------------------------------------------------

-- The plan keeps its own copy of the recipe, so removing a recipe from the
-- cookbook leaves past and current weeks as they were.
alter table public.planned_meals
  add column recipe_id uuid references public.recipes (id) on delete set null;

create index planned_meals_recipe_id_idx on public.planned_meals (recipe_id)
  where recipe_id is not null;

grant insert (recipe_id) on public.planned_meals to authenticated;
grant update (recipe_id) on public.planned_meals to authenticated;

-- A foreign key check ignores RLS, so the policies make sure a dinner can only
-- point at one of the user's own recipes.
drop policy "Users can add meals to their own plans" on public.planned_meals;
drop policy "Users can change meals in their own plans" on public.planned_meals;

create policy "Users can add meals to their own plans"
  on public.planned_meals for insert to authenticated
  with check (
    exists (
      select 1 from public.meal_plans
      where id = meal_plan_id and user_id = (select auth.uid())
    )
    and (recipe_id is null or exists (
      select 1 from public.recipes
      where id = recipe_id and user_id = (select auth.uid())
    ))
  );

create policy "Users can change meals in their own plans"
  on public.planned_meals for update to authenticated
  using (exists (
    select 1 from public.meal_plans
    where id = meal_plan_id and user_id = (select auth.uid())
  ))
  with check (
    exists (
      select 1 from public.meal_plans
      where id = meal_plan_id and user_id = (select auth.uid())
    )
    and (recipe_id is null or exists (
      select 1 from public.recipes
      where id = recipe_id and user_id = (select auth.uid())
    ))
  );

-- Same save as before, plus the recipe each dinner came from.
create or replace function public.save_meal_plan(p_week_start date, p_meals jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  plan_id uuid;
begin
  if jsonb_array_length(p_meals) = 0 then
    raise exception 'A meal plan needs at least one meal' using errcode = '22023';
  end if;

  delete from public.meal_plans
  where user_id = (select auth.uid()) and week_start = p_week_start;

  insert into public.meal_plans (user_id, week_start)
  values ((select auth.uid()), p_week_start)
  returning id into plan_id;

  insert into public.planned_meals
    (meal_plan_id, position, title, summary, total_minutes, servings, ingredients, steps,
     nights, cuisine, main_protein, recipe_id)
  select
    plan_id,
    (meals.ordinality - 1)::smallint,
    meals.meal ->> 'title',
    meals.meal ->> 'summary',
    (meals.meal ->> 'total_minutes')::smallint,
    (meals.meal ->> 'servings')::smallint,
    meals.meal -> 'ingredients',
    meals.meal -> 'steps',
    coalesce((meals.meal ->> 'nights')::smallint, 1),
    meals.meal ->> 'cuisine',
    meals.meal ->> 'main_protein',
    (meals.meal ->> 'recipe_id')::uuid
  from jsonb_array_elements(p_meals) with ordinality as meals (meal, ordinality);

  return plan_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- How often saved recipes come back
-- ---------------------------------------------------------------------------

-- 'new': one a week (in weeks of three or more dinners), 'mix': about half
-- the week, 'favorites': all but one dinner. See lib/cookbook.ts.
alter table public.profiles
  add column cookbook_mix text not null default 'new'
  check (cookbook_mix in ('new', 'mix', 'favorites'));

grant update (cookbook_mix) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Dinners already loved start out in the cookbook
-- ---------------------------------------------------------------------------

-- Loved dinners used to come back by title only. Keep the most recent planned
-- copy of each one still around, with amounts for a single night.
with loved as (
  select distinct on (rating.user_id, rating.title)
    rating.user_id, meal.id as meal_id, meal.title, meal.summary, meal.total_minutes,
    meal.servings, meal.nights, meal.ingredients, meal.steps, meal.cuisine, meal.main_protein
  from public.meal_ratings rating
  join public.meal_plans plan on plan.user_id = rating.user_id
  join public.planned_meals meal on meal.meal_plan_id = plan.id and meal.title = rating.title
  where rating.rating = 'loved'
  order by rating.user_id, rating.title, plan.week_start desc
),
saved as (
  insert into public.recipes
    (user_id, title, summary, total_minutes, servings, ingredients, steps, cuisine, main_protein)
  select
    loved.user_id, loved.title, loved.summary, loved.total_minutes, loved.servings,
    (
      select jsonb_agg(
        jsonb_set(
          ingredient,
          '{quantity}',
          -- Recipes need a positive amount, even a pinch split three ways.
          to_jsonb(greatest(round((ingredient ->> 'quantity')::numeric / loved.nights, 2), 0.01))
        )
        order by position
      )
      from jsonb_array_elements(loved.ingredients) with ordinality as items (ingredient, position)
    ),
    loved.steps, loved.cuisine, loved.main_protein
  from loved
  returning id, user_id, title
)
update public.planned_meals meal
set recipe_id = saved.id
from saved, public.meal_plans plan
where meal.meal_plan_id = plan.id
  and plan.user_id = saved.user_id
  and meal.title = saved.title;
