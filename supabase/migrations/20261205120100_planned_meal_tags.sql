-- The cuisine each dinner was planned under and its main protein, so the next
-- plan can spread cuisines across weeks and a swap can avoid the rest of the
-- week's proteins. Plans made before this have neither.

alter table public.planned_meals
  add column cuisine text check (char_length(cuisine) <= 40),
  add column main_protein text check (char_length(main_protein) <= 40);

grant insert (cuisine, main_protein) on public.planned_meals to authenticated;
grant update (cuisine, main_protein) on public.planned_meals to authenticated;

-- Same save as before, plus each dinner's cuisine and main protein.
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
     nights, cuisine, main_protein)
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
    meals.meal ->> 'main_protein'
  from jsonb_array_elements(p_meals) with ordinality as meals (meal, ordinality);

  return plan_id;
end;
$$;
