-- Meal ratings and swaps: row level security.
begin;
select plan(10);

insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com');

insert into public.meal_ratings (user_id, title, rating)
values ('22222222-2222-2222-2222-222222222222', 'Bean chili', 'loved');

insert into public.meal_swaps (user_id, title, reason)
values ('22222222-2222-2222-2222-222222222222', 'Tuna melt', 'ingredient');

-- Signed out.
set local role anon;

select throws_ok(
  'select * from public.meal_ratings',
  '42501',
  null,
  'signed-out users cannot read meal ratings'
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
  'select title from public.meal_ratings',
  'users cannot see someone else''s meal ratings'
);

select is_empty(
  'select title from public.meal_swaps',
  'users cannot see someone else''s meal swaps'
);

-- The app's save: an upsert that replaces an earlier verdict.
select lives_ok(
  $$ insert into public.meal_ratings (user_id, title, rating, cuisine)
     values ('11111111-1111-1111-1111-111111111111', 'Bean chili', 'disliked', 'Tex-Mex') $$,
  'users can rate a dinner, even one someone else rated'
);

select results_eq(
  $$ insert into public.meal_ratings (user_id, title, rating, cuisine, rated_at)
     values ('11111111-1111-1111-1111-111111111111', 'Bean chili', 'loved', 'Tex-Mex', now())
     on conflict (user_id, title) do update set
       user_id = excluded.user_id,
       title = excluded.title,
       rating = excluded.rating,
       cuisine = excluded.cuisine,
       rated_at = excluded.rated_at
     returning rating $$,
  $$ values ('loved') $$,
  'rating a dinner again replaces the earlier verdict'
);

select throws_ok(
  $$ insert into public.meal_ratings (user_id, title, rating)
     values ('22222222-2222-2222-2222-222222222222', 'Tacos', 'disliked') $$,
  '42501',
  null,
  'users cannot rate dinners for someone else'
);

select is_empty(
  $$ delete from public.meal_ratings
     where user_id = '22222222-2222-2222-2222-222222222222' returning title $$,
  'users cannot clear someone else''s ratings'
);

select lives_ok(
  $$ insert into public.meal_swaps (user_id, title, reason)
     values ('11111111-1111-1111-1111-111111111111', 'Tuna melt', 'too-long') $$,
  'users can record a swap'
);

select throws_ok(
  $$ insert into public.meal_swaps (user_id, title, reason)
     values ('22222222-2222-2222-2222-222222222222', 'Tuna melt', 'too-long') $$,
  '42501',
  null,
  'users cannot record swaps for someone else'
);

select throws_ok(
  $$ update public.meal_swaps set reason = 'not-in-mood' $$,
  '42501',
  null,
  'swaps cannot be edited'
);

select * from finish();
rollback;
