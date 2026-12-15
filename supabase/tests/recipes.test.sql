-- Cookbook recipes: row level security, and dinners linking only to their
-- owner's recipes.
begin;
select plan(11);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

-- Bob has a recipe. Alice has a plan with one dinner.
insert into public.recipes (id, user_id, title, total_minutes, servings, ingredients, steps)
values (
  'b0b0b0b0-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'Bean chili',
  40, 2, '[{"name": "black beans", "quantity": 2, "unit": "can"}]', '["Simmer everything."]'
);

insert into public.meal_plans (id, user_id, week_start)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', '2026-12-14');

insert into public.planned_meals
  (id, meal_plan_id, position, title, total_minutes, servings, ingredients, steps)
values (
  'a1a1a1a1-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 0, 'Tacos', 30, 2,
  '[{"name": "tortillas", "quantity": 8, "unit": "each"}]', '["Warm the tortillas."]'
);

-- Signed out.
set local role anon;

select throws_ok(
  'select * from public.recipes',
  '42501',
  null,
  'signed-out users cannot read recipes'
);

-- Signed in as Alice.
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}',
  true
);

select is_empty(
  'select id from public.recipes',
  'users cannot see someone else''s recipes'
);

select lives_ok(
  $$ insert into public.recipes (user_id, title, total_minutes, servings, ingredients, steps, source)
     values ('11111111-1111-1111-1111-111111111111', 'Tacos', 30, 2, '[{"name": "tortillas", "quantity": 8, "unit": "each"}]',
       '["Warm the tortillas."]', 'text') $$,
  'users can save a recipe'
);

select throws_ok(
  $$ insert into public.recipes (user_id, title, total_minutes, servings, ingredients, steps)
     values ('22222222-2222-2222-2222-222222222222', 'Soup', 30, 2,
       '[{"name": "stock", "quantity": 1, "unit": "l"}]', '["Heat it."]') $$,
  '42501',
  null,
  'users cannot save recipes for someone else'
);

select lives_ok(
  $$ update public.recipes set queued_for = '2026-12-21', rotate = false
     where title = 'Tacos' $$,
  'users can ask for a recipe in a week and stop it coming back on its own'
);

select throws_ok(
  $$ update public.recipes set queued_for = '2026-12-22'
     where title = 'Tacos' $$,
  '23514',
  null,
  'a recipe is asked for in a week by its Monday'
);

select is_empty(
  $$ update public.recipes set rotate = false
     where id = 'b0b0b0b0-0000-0000-0000-000000000000' returning id $$,
  'users cannot change someone else''s recipes'
);

-- Linking dinners to recipes.
select lives_ok(
  $$ update public.planned_meals set recipe_id = (select id from public.recipes where title = 'Tacos')
     where id = 'a1a1a1a1-0000-0000-0000-000000000000' $$,
  'a dinner can point at one of the user''s own recipes'
);

select throws_ok(
  $$ update public.planned_meals set recipe_id = 'b0b0b0b0-0000-0000-0000-000000000000'
     where id = 'a1a1a1a1-0000-0000-0000-000000000000' $$,
  '42501',
  null,
  'a dinner cannot point at someone else''s recipe'
);

select throws_ok(
  $$ select public.save_meal_plan('2026-12-21', '[{"title": "Chili", "summary": "", "total_minutes": 40,
       "servings": 2, "ingredients": [{"name": "beans", "quantity": 1, "unit": "can"}],
       "steps": ["Cook."], "recipe_id": "b0b0b0b0-0000-0000-0000-000000000000"}]') $$,
  '42501',
  null,
  'saving a plan cannot point a dinner at someone else''s recipe'
);

-- Removing a recipe keeps the dinner planned from it.
delete from public.recipes where title = 'Tacos';

select results_eq(
  $$ select title, recipe_id from public.planned_meals
     where id = 'a1a1a1a1-0000-0000-0000-000000000000' $$,
  $$ values ('Tacos'::text, null::uuid) $$,
  'removing a recipe from the cookbook leaves its planned dinner in place'
);

select * from finish();
rollback;
