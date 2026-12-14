-- KyaBolte starter content: the eight categories and forty opening questions.
--
-- Questions are published with zero votes. No vote counts are invented: every
-- number the site shows comes from real votes. Safe to run more than once.

insert into public.categories (slug, name, display_order) values
  ('sports', 'Cricket & Sports', 0),
  ('entertainment', 'Movies & Entertainment', 1),
  ('relationships', 'Relationships & Life', 2),
  ('gaming', 'Gaming & Esports', 3),
  ('tech', 'Technology & AI', 4),
  ('career', 'Career & Money', 5),
  ('food', 'Indian Food & Lifestyle', 6),
  ('trending', 'Trending India', 7)
on conflict (slug) do update set name = excluded.name, display_order = excluded.display_order;

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Dhoni or Kohli?', private.slugify('Dhoni or Kohli?'), c.id, 'published', true, now() - interval '0 hours'
    from public.categories c
   where c.slug = 'sports' and not exists (select 1 from public.polls x where x.question = 'Dhoni or Kohli?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('MS Dhoni', 0), ('Virat Kohli', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'IPL or international cricket: which do you enjoy more?', private.slugify('IPL or international cricket: which do you enjoy more?'), c.id, 'published', false, now() - interval '7 hours'
    from public.categories c
   where c.slug = 'sports' and not exists (select 1 from public.polls x where x.question = 'IPL or international cricket: which do you enjoy more?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('IPL', 0), ('International cricket', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Test cricket or T20?', private.slugify('Test cricket or T20?'), c.id, 'published', false, now() - interval '14 hours'
    from public.categories c
   where c.slug = 'sports' and not exists (select 1 from public.polls x where x.question = 'Test cricket or T20?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Test cricket', 0), ('T20', 1), ('ODIs are the sweet spot', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Cricket or football?', private.slugify('Cricket or football?'), c.id, 'published', false, now() - interval '21 hours'
    from public.categories c
   where c.slug = 'sports' and not exists (select 1 from public.polls x where x.question = 'Cricket or football?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Cricket', 0), ('Football', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Which was the best era of Indian cricket?', private.slugify('Which was the best era of Indian cricket?'), c.id, 'published', false, now() - interval '28 hours'
    from public.categories c
   where c.slug = 'sports' and not exists (select 1 from public.polls x where x.question = 'Which was the best era of Indian cricket?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('The 1983 generation', 0), ('The 2000s under Ganguly', 1), ('The Dhoni years', 2), ('The current team', 3)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Bollywood or South Indian cinema?', private.slugify('Bollywood or South Indian cinema?'), c.id, 'published', true, now() - interval '35 hours'
    from public.categories c
   where c.slug = 'entertainment' and not exists (select 1 from public.polls x where x.question = 'Bollywood or South Indian cinema?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Bollywood', 0), ('South Indian cinema', 1), ('Good films win, language aside', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Old Bollywood or new Bollywood?', private.slugify('Old Bollywood or new Bollywood?'), c.id, 'published', false, now() - interval '2 hours'
    from public.categories c
   where c.slug = 'entertainment' and not exists (select 1 from public.polls x where x.question = 'Old Bollywood or new Bollywood?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Old Bollywood', 0), ('New Bollywood', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Theatre or OTT for a new film?', private.slugify('Theatre or OTT for a new film?'), c.id, 'published', false, now() - interval '9 hours'
    from public.categories c
   where c.slug = 'entertainment' and not exists (select 1 from public.polls x where x.question = 'Theatre or OTT for a new film?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Theatre', 0), ('OTT at home', 1), ('Depends on the film', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Which genre do you never get tired of?', private.slugify('Which genre do you never get tired of?'), c.id, 'published', false, now() - interval '16 hours'
    from public.categories c
   where c.slug = 'entertainment' and not exists (select 1 from public.polls x where x.question = 'Which genre do you never get tired of?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Comedy', 0), ('Action', 1), ('Thriller', 2), ('Romance', 3)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Are sequels worth watching?', private.slugify('Are sequels worth watching?'), c.id, 'published', false, now() - interval '23 hours'
    from public.categories c
   where c.slug = 'entertainment' and not exists (select 1 from public.polls x where x.question = 'Are sequels worth watching?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, bring them on', 0), ('No, the first is always better', 1), ('Only a few get it right', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Love marriage or arranged marriage?', private.slugify('Love marriage or arranged marriage?'), c.id, 'published', true, now() - interval '30 hours'
    from public.categories c
   where c.slug = 'relationships' and not exists (select 1 from public.polls x where x.question = 'Love marriage or arranged marriage?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Love marriage', 0), ('Arranged marriage', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Can long-distance relationships really work?', private.slugify('Can long-distance relationships really work?'), c.id, 'published', false, now() - interval '37 hours'
    from public.categories c
   where c.slug = 'relationships' and not exists (select 1 from public.polls x where x.question = 'Can long-distance relationships really work?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, with effort', 0), ('No, too hard', 1), ('Only for a short time', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Friendship or relationship: which needs more effort?', private.slugify('Friendship or relationship: which needs more effort?'), c.id, 'published', false, now() - interval '4 hours'
    from public.categories c
   where c.slug = 'relationships' and not exists (select 1 from public.polls x where x.question = 'Friendship or relationship: which needs more effort?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Friendship', 0), ('Relationship', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Is marriage necessary for a happy life?', private.slugify('Is marriage necessary for a happy life?'), c.id, 'published', false, now() - interval '11 hours'
    from public.categories c
   where c.slug = 'relationships' and not exists (select 1 from public.polls x where x.question = 'Is marriage necessary for a happy life?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes', 0), ('No', 1), ('Depends on the person', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Should couples split expenses equally?', private.slugify('Should couples split expenses equally?'), c.id, 'published', false, now() - interval '18 hours'
    from public.categories c
   where c.slug = 'relationships' and not exists (select 1 from public.polls x where x.question = 'Should couples split expenses equally?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, 50-50', 0), ('No, split by income', 1), ('Whoever can, pays', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'BGMI or Free Fire?', private.slugify('BGMI or Free Fire?'), c.id, 'published', false, now() - interval '25 hours'
    from public.categories c
   where c.slug = 'gaming' and not exists (select 1 from public.polls x where x.question = 'BGMI or Free Fire?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('BGMI', 0), ('Free Fire', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'PC or console gaming?', private.slugify('PC or console gaming?'), c.id, 'published', false, now() - interval '32 hours'
    from public.categories c
   where c.slug = 'gaming' and not exists (select 1 from public.polls x where x.question = 'PC or console gaming?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('PC', 0), ('Console', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Mobile gaming or PC gaming?', private.slugify('Mobile gaming or PC gaming?'), c.id, 'published', false, now() - interval '39 hours'
    from public.categories c
   where c.slug = 'gaming' and not exists (select 1 from public.polls x where x.question = 'Mobile gaming or PC gaming?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Mobile', 0), ('PC', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Solo or multiplayer?', private.slugify('Solo or multiplayer?'), c.id, 'published', false, now() - interval '6 hours'
    from public.categories c
   where c.slug = 'gaming' and not exists (select 1 from public.polls x where x.question = 'Solo or multiplayer?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Solo', 0), ('Multiplayer with friends', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Are esports real sports?', private.slugify('Are esports real sports?'), c.id, 'published', false, now() - interval '13 hours'
    from public.categories c
   where c.slug = 'gaming' and not exists (select 1 from public.polls x where x.question = 'Are esports real sports?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, it takes real skill', 0), ('No, it is entertainment', 1), ('Not yet, but soon', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Is AI creating more opportunities or taking away jobs?', private.slugify('Is AI creating more opportunities or taking away jobs?'), c.id, 'published', true, now() - interval '20 hours'
    from public.categories c
   where c.slug = 'tech' and not exists (select 1 from public.polls x where x.question = 'Is AI creating more opportunities or taking away jobs?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Creating opportunities', 0), ('Taking away jobs', 1), ('Both', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Android or iPhone?', private.slugify('Android or iPhone?'), c.id, 'published', false, now() - interval '27 hours'
    from public.categories c
   where c.slug = 'tech' and not exists (select 1 from public.polls x where x.question = 'Android or iPhone?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Android', 0), ('iPhone', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Can AI replace software developers?', private.slugify('Can AI replace software developers?'), c.id, 'published', false, now() - interval '34 hours'
    from public.categories c
   where c.slug = 'tech' and not exists (select 1 from public.polls x where x.question = 'Can AI replace software developers?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, most of them', 0), ('No, it will assist them', 1), ('Only junior roles', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Online shopping or offline shopping?', private.slugify('Online shopping or offline shopping?'), c.id, 'published', false, now() - interval '1 hours'
    from public.categories c
   where c.slug = 'tech' and not exists (select 1 from public.polls x where x.question = 'Online shopping or offline shopping?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Online', 0), ('Offline', 1), ('Depends on what I am buying', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Is social media making our lives better?', private.slugify('Is social media making our lives better?'), c.id, 'published', false, now() - interval '8 hours'
    from public.categories c
   where c.slug = 'tech' and not exists (select 1 from public.polls x where x.question = 'Is social media making our lives better?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes', 0), ('No', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Government job or private job?', private.slugify('Government job or private job?'), c.id, 'published', false, now() - interval '15 hours'
    from public.categories c
   where c.slug = 'career' and not exists (select 1 from public.polls x where x.question = 'Government job or private job?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Government job', 0), ('Private job', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Startup or corporate job?', private.slugify('Startup or corporate job?'), c.id, 'published', false, now() - interval '22 hours'
    from public.categories c
   where c.slug = 'career' and not exists (select 1 from public.polls x where x.question = 'Startup or corporate job?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Startup', 0), ('Corporate', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Salary or work-life balance?', private.slugify('Salary or work-life balance?'), c.id, 'published', false, now() - interval '29 hours'
    from public.categories c
   where c.slug = 'career' and not exists (select 1 from public.polls x where x.question = 'Salary or work-life balance?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Salary', 0), ('Work-life balance', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Work from home or office?', private.slugify('Work from home or office?'), c.id, 'published', true, now() - interval '36 hours'
    from public.categories c
   where c.slug = 'career' and not exists (select 1 from public.polls x where x.question = 'Work from home or office?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Work from home', 0), ('Office', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Experience or degree: which matters more?', private.slugify('Experience or degree: which matters more?'), c.id, 'published', false, now() - interval '3 hours'
    from public.categories c
   where c.slug = 'career' and not exists (select 1 from public.polls x where x.question = 'Experience or degree: which matters more?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Experience', 0), ('Degree', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Chai or coffee?', private.slugify('Chai or coffee?'), c.id, 'published', true, now() - interval '10 hours'
    from public.categories c
   where c.slug = 'food' and not exists (select 1 from public.polls x where x.question = 'Chai or coffee?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Chai', 0), ('Coffee', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Momos or samosa?', private.slugify('Momos or samosa?'), c.id, 'published', false, now() - interval '17 hours'
    from public.categories c
   where c.slug = 'food' and not exists (select 1 from public.polls x where x.question = 'Momos or samosa?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Momos', 0), ('Samosa', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'North Indian or South Indian food?', private.slugify('North Indian or South Indian food?'), c.id, 'published', false, now() - interval '24 hours'
    from public.categories c
   where c.slug = 'food' and not exists (select 1 from public.polls x where x.question = 'North Indian or South Indian food?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('North Indian', 0), ('South Indian', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Street food or restaurant food?', private.slugify('Street food or restaurant food?'), c.id, 'published', false, now() - interval '31 hours'
    from public.categories c
   where c.slug = 'food' and not exists (select 1 from public.polls x where x.question = 'Street food or restaurant food?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Street food', 0), ('Restaurant food', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Home-cooked food or eating out?', private.slugify('Home-cooked food or eating out?'), c.id, 'published', false, now() - interval '38 hours'
    from public.categories c
   where c.slug = 'food' and not exists (select 1 from public.polls x where x.question = 'Home-cooked food or eating out?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Ghar ka khana', 0), ('Eating out', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Reels or long videos?', private.slugify('Reels or long videos?'), c.id, 'published', false, now() - interval '5 hours'
    from public.categories c
   where c.slug = 'trending' and not exists (select 1 from public.polls x where x.question = 'Reels or long videos?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Reels and Shorts', 0), ('Long videos', 1)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Is a 70-hour work week ever justified?', private.slugify('Is a 70-hour work week ever justified?'), c.id, 'published', false, now() - interval '12 hours'
    from public.categories c
   where c.slug = 'trending' and not exists (select 1 from public.polls x where x.question = 'Is a 70-hour work week ever justified?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, to build something big', 0), ('No, never', 1), ('Only if it is your own choice', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Are big festive sales really worth the hype?', private.slugify('Are big festive sales really worth the hype?'), c.id, 'published', false, now() - interval '19 hours'
    from public.categories c
   where c.slug = 'trending' and not exists (select 1 from public.polls x where x.question = 'Are big festive sales really worth the hype?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, great deals', 0), ('No, mostly marketing', 1), ('Only if you plan ahead', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Metro or cab for the daily commute?', private.slugify('Metro or cab for the daily commute?'), c.id, 'published', false, now() - interval '26 hours'
    from public.categories c
   where c.slug = 'trending' and not exists (select 1 from public.polls x where x.question = 'Metro or cab for the daily commute?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Metro', 0), ('Cab or auto', 1), ('My own vehicle', 2)) as t(txt, ord);

with p as (
  insert into public.polls (question, slug, category_id, status, is_featured, published_at)
  select 'Should Indian weddings be smaller?', private.slugify('Should Indian weddings be smaller?'), c.id, 'published', false, now() - interval '33 hours'
    from public.categories c
   where c.slug = 'trending' and not exists (select 1 from public.polls x where x.question = 'Should Indian weddings be smaller?')
  returning id
)
insert into public.poll_options (poll_id, option_text, display_order)
select p.id, t.txt, t.ord from p cross join (values ('Yes, keep it simple', 0), ('No, bigger is better', 1), ('Somewhere in between', 2)) as t(txt, ord);
