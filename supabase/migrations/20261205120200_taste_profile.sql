-- Taste profile: cuisines the user loves, how adventurous they like dinners,
-- and how long they want to spend cooking on a weeknight. The planner reads
-- these with the rest of their food preferences. Cuisine names come from the
-- app's list (lib/meal-variety.ts).

alter table public.food_preferences
  add column cuisines text[] not null default '{}' check (cardinality(cuisines) <= 30),
  add column adventurousness text not null default 'balanced'
    check (adventurousness in ('classic', 'balanced', 'adventurous')),
  add column weeknight_minutes smallint not null default 45
    check (weeknight_minutes between 15 and 90);

grant insert (cuisines, adventurousness, weeknight_minutes) on public.food_preferences to authenticated;
grant update (cuisines, adventurousness, weeknight_minutes) on public.food_preferences to authenticated;
