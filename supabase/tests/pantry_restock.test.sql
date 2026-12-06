-- Grocery trips and stock_pantry: row level security, merging by name, and
-- settling a trip only once.
begin;
select plan(14);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.meal_plans (id, user_id, week_start)
values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', '2026-11-02');

insert into public.grocery_trips (id, user_id, source, items)
values (
  'b0b0b0b0-b0b0-b0b0-b0b0-b0b0b0b0b0b0', '22222222-2222-2222-2222-222222222222', 'store',
  '[{"name": "rice", "quantity": 2, "unit": "lb", "aisle": "pantry", "product": null}]'
);

insert into public.pantry_items (user_id, name, quantity, unit)
values
  ('11111111-1111-1111-1111-111111111111', ' Olive   Oil ', 100, 'ml'),
  ('22222222-2222-2222-2222-222222222222', 'olive oil', 500, 'ml');

-- Signed out.
set local role anon;

select throws_ok(
  'select * from public.grocery_trips',
  '42501',
  null,
  'signed-out users cannot read grocery trips'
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
  'select id from public.grocery_trips',
  'users cannot see someone else''s grocery trips'
);

select lives_ok(
  $$ insert into public.grocery_trips (user_id, source, items)
     values (
       '11111111-1111-1111-1111-111111111111', 'kroger',
       '[{"name": "eggs", "quantity": 12, "unit": "each", "aisle": "dairy-eggs", "product": null}]'
     ) $$,
  'users can record their own grocery trips'
);

select throws_ok(
  $$ insert into public.grocery_trips (user_id, source, items)
     values ('22222222-2222-2222-2222-222222222222', 'store', '[{"name": "eggs"}]') $$,
  '42501',
  null,
  'users cannot record grocery trips for someone else'
);

select throws_ok(
  $$ insert into public.grocery_trips (user_id, meal_plan_id, source, items)
     values (
       '11111111-1111-1111-1111-111111111111', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
       'store', '[{"name": "eggs"}]'
     ) $$,
  '42501',
  null,
  'users cannot attach a grocery trip to someone else''s meal plan'
);

select is_empty(
  $$ update public.grocery_trips set status = 'dismissed'
     where id = 'b0b0b0b0-b0b0-b0b0-b0b0-b0b0b0b0b0b0' returning id $$,
  'users cannot settle someone else''s grocery trip'
);

-- Stocking merges with the item of the same normalized name and adds new ones.
select lives_ok(
  $$ select public.stock_pantry(
       '[
         {"name": "olive oil", "state": "have", "quantity": 600, "unit": "ml", "aisle": "pantry",
          "bought_on": "2026-11-05", "opened_on": null, "expires_on": null},
         {"name": "eggs", "state": "have", "quantity": 12, "unit": "each", "aisle": "dairy-eggs",
          "bought_on": "2026-11-05", "opened_on": null, "expires_on": null}
       ]'::jsonb,
       (select id from public.grocery_trips where source = 'kroger')
     ) $$,
  'users can stock their pantry from their own grocery trip'
);

select results_eq(
  $$ select name, quantity::float, aisle, bought_on::text
     from public.pantry_items order by name $$,
  $$ values (' Olive   Oil ', 600::float, 'pantry', '2026-11-05'), ('eggs', 12::float, 'dairy-eggs', '2026-11-05') $$,
  'stocking updates the existing item in place and adds the new one'
);

select results_eq(
  $$ select status, settled_at is not null from public.grocery_trips
     where id = (select id from public.grocery_trips where source = 'kroger') $$,
  $$ values ('stocked', true) $$,
  'stocking from a trip marks it stocked'
);

select throws_ok(
  $$ select public.stock_pantry(
       '[{"name": "eggs", "state": "have", "quantity": 24, "unit": "each", "aisle": "dairy-eggs"}]'::jsonb,
       (select id from public.grocery_trips where source = 'kroger')
     ) $$,
  'P0002',
  null,
  'a trip that was already stocked cannot be added again'
);

select results_eq(
  $$ select quantity::float from public.pantry_items where name = 'eggs' $$,
  $$ values (12::float) $$,
  'a refused restock leaves the pantry as it was'
);

select is_empty(
  $$ update public.grocery_trips set status = 'pending'
     where id = (select id from public.grocery_trips where source = 'kroger') returning id $$,
  'a stocked trip cannot be reopened'
);

select throws_ok(
  $$ select public.stock_pantry(
       '[{"name": "rice", "state": "have", "quantity": 2, "unit": "lb", "aisle": "pantry"}]'::jsonb,
       'b0b0b0b0-b0b0-b0b0-b0b0-b0b0b0b0b0b0'
     ) $$,
  'P0002',
  null,
  'users cannot stock their pantry from someone else''s trip'
);

reset role;

select results_eq(
  $$ select (select quantity::float from public.pantry_items
             where user_id = '22222222-2222-2222-2222-222222222222'),
            (select status from public.grocery_trips
             where id = 'b0b0b0b0-b0b0-b0b0-b0b0-b0b0b0b0b0b0') $$,
  $$ values (500::float, 'pending') $$,
  'other users'' pantry items and trips remain untouched'
);

select * from finish();
rollback;
