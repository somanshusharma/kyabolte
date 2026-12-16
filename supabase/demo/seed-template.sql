-- DEMO content for testing every slide type. Built by build-demo.mjs: do not edit demo-seed.sql by hand.
-- Every question starts with "DEMO: ", with no votes, entries or prize. Remove it all with remove-demo.sql.
-- Blocks, settings and results go through the same checks as the admin editors.

-- ---------------------------------------------------------------- polls
do $do$
declare
  r record;
  v_poll uuid;
  v_seed text;
  v_blocks jsonb;
  v_clip int;
  v_caps jsonb;
  v_hour interval := interval '1 hour';
begin
  for r in
    select f[1] as kind, f[2] as cat, f[3] as q, string_to_array(f[4], ';') as opts, f[5] as caps,
           row_number() over (partition by f[1] order by ord) as n,
           array_position(array['text', 'photo', 'video', 'voice', 'yes_no', 'picture'], f[1]) as k
      from (select string_to_array(l, '|') as f, ord
              from regexp_split_to_table(btrim($demo$
{{POLLS}}
$demo$, E' \r\n'), E'\r?\n') with ordinality as t(l, ord)) s
  loop
    v_seed := 'kb-' || r.kind || r.n;
    v_clip := (r.n - 1) % 3;

    v_blocks := case r.n % 6
      when 1 then '[{"type":"context","text":"DEMO context: a short background line shown under the question."}]'
      when 2 then '[{"type":"read_more","title":"Read more","text":"DEMO text that opens in place. It is here to test longer reading inside a slide, so it runs to a few sentences. Nothing in it is a real fact or claim."}]'
      when 3 then '[{"type":"sources","items":[{"label":"Demo source","url":"https://example.com"}]}]'
      when 4 then '[{"type":"gallery","images":[{"url":"https://picsum.photos/seed/kb-g1/600/400","alt":"Demo photo 1"},{"url":"https://picsum.photos/seed/kb-g2/600/400","alt":"Demo photo 2"},{"url":"https://picsum.photos/seed/kb-g3/600/400","alt":"Demo photo 3"}]}]'
      when 5 then '[{"type":"note","text":"DEMO note: use this for a correction or an update.","tone":"info"}]'
      else '[]' end::jsonb;
    if r.kind = 'video' then
      v_blocks := jsonb_build_array(jsonb_build_object('type', 'sources', 'items', jsonb_build_array(jsonb_build_object(
        'label', (array['Clip: Big Buck Bunny, Blender Foundation (CC BY)', 'Clip: Jellyfish, test-videos.co.uk', 'Clip: Sintel, Blender Foundation (CC BY)'])[v_clip + 1],
        'url', 'https://test-videos.co.uk/'))));
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('start', split_part(c, ',', 1)::numeric, 'end', split_part(c, ',', 2)::numeric,
                                                 'text', regexp_replace(c, '^[^,]*,[^,]*,', '')) order by o), '[]'::jsonb)
      into v_caps from unnest(string_to_array(r.caps, ';')) with ordinality as x(c, o);

    insert into public.polls (question, slug, category_id, status, scheduled_at, published_at, closes_at,
                              is_sponsored, sponsor_name, sponsor_note, is_election, allow_vote_change,
                              image_url, video_url, audio_url, audio_captions, content_blocks, layout, poll_format)
    select 'DEMO: ' || r.q, private.slugify('DEMO: ' || r.q), c.id,
           case r.kind when 'draft' then 'draft' when 'scheduled' then 'scheduled' else 'published' end,
           case when r.kind = 'scheduled' then now() + interval '3 days' end,
           -- Types take turns in the feed: text, photo, video, voice, yes/no, picture, text, ...
           case when r.kind not in ('draft', 'scheduled') then now() - ((r.n - 1) * 6 + coalesce(r.k, 7)) * interval '1 minute' end,
           case when r.kind = 'closed' then now() - v_hour when r.n % 6 = 0 then now() + interval '2 days' end,
           r.n = 10, case when r.n = 10 then 'Demo Brand' end, case when r.n = 10 then 'DEMO sponsor for testing. Not a real brand.' end,
           r.kind = 'election', r.n % 5 = 0,
           case when r.kind = 'photo' or (r.kind = 'yes_no' and r.n % 2 = 0) then 'https://picsum.photos/seed/' || v_seed || '/900/1200' end,
           case when r.kind = 'video' then 'https://test-videos.co.uk/vids/' ||
             (array['bigbuckbunny/mp4/h264/360/Big_Buck_Bunny_360_10s_1MB.mp4', 'jellyfish/mp4/h264/360/Jellyfish_360_10s_1MB.mp4', 'sintel/mp4/h264/360/Sintel_360_10s_1MB.mp4'])[v_clip + 1] end,
           case when r.kind = 'voice' then '{{VOICE_BASE}}v' || lpad(r.n::text, 2, '0') || '.wav' end,
           v_caps, private.clean_blocks(v_blocks),
           case r.kind when 'text' then 'poster' when 'photo' then 'photo' when 'video' then 'full' when 'voice' then 'audio' else 'auto' end,
           case r.kind when 'yes_no' then 'yes_no' when 'picture' then 'image_choice' else 'choice' end
      from public.categories c where c.slug = r.cat
    returning id into strict v_poll;

    insert into public.poll_options (poll_id, option_text, display_order, image_url)
    select v_poll, o, i - 1, case when r.kind = 'picture' then 'https://picsum.photos/seed/' || v_seed || '-' || i || '/600/600' end
      from unnest(r.opts) with ordinality as x(o, i);
  end loop;
end
$do$;

-- ---------------------------------------------------------- predictions
-- Per format: 26 open, 2 closed and waiting for a result, 1 with a demo result, 1 cancelled.
do $do$
declare
  r record;
  v_pr public.predictions;
  v_cfg jsonb;
  v_blocks jsonb;
  v_result jsonb;
  v_choice boolean;
begin
  for r in
    select f[1] as format, f[2] as cat, f[3] as q, string_to_array(f[4], ';') as a, f[5] as unit,
           row_number() over (partition by f[1] order by ord) as n
      from (select string_to_array(l, '|') as f, ord
              from regexp_split_to_table(btrim($demo$
{{PREDICTIONS}}
$demo$, E' \r\n'), E'\r?\n') with ordinality as t(l, ord)) s
  loop
    v_choice := private.prediction_is_choice(r.format);
    v_cfg := case r.format
      when 'range_choice' then jsonb_build_object('unit', r.unit)
      when 'exact_number' then jsonb_build_object('min', r.a[1]::numeric, 'max', r.a[2]::numeric, 'step', r.a[3]::numeric, 'unit', r.a[4], 'tolerance', r.a[5]::numeric)
      when 'numeric_range' then jsonb_build_object('min', r.a[1]::numeric, 'max', r.a[2]::numeric, 'step', r.a[3]::numeric, 'unit', r.a[4], 'max_width', r.a[5]::numeric)
      when 'percentage' then jsonb_build_object('tolerance', r.a[1]::numeric)
      when 'score' then jsonb_build_object('team_a', r.a[1], 'team_b', r.a[2], 'max', r.a[3]::numeric, 'outcome_share', r.a[4]::numeric)
      when 'date' then jsonb_build_object('min_date', current_date + 1, 'max_date', current_date + r.a[1]::int, 'tolerance_days', r.a[2]::numeric)
      when 'ranking' then jsonb_build_object('items', to_jsonb(r.a))
      else '{}'::jsonb end;
    v_blocks := case r.n % 4
      when 1 then '[{"type":"context","text":"DEMO context: what to know before you predict."}]'
      when 2 then '[{"type":"read_more","title":"How this is decided","text":"DEMO text. A real prediction would name the public source that decides the result here."}]'
      else '[]' end::jsonb;

    insert into public.predictions (slug, question, details, category_id, closes_at, points, status, format, config,
                                    content_blocks, image_url, confidence_enabled, reveal_crowd)
    select private.slugify('DEMO: ' || r.q), 'DEMO: ' || r.q, 'DEMO prediction for testing. It is not about a real event.', c.id,
           case when r.n <= 26 then now() + r.n * interval '1 day' else now() - interval '1 hour' end,
           (array[10, 20, 30, 50])[(r.n - 1) % 4 + 1], case when r.n = 30 then 'void' else 'open' end, r.format,
           private.clean_prediction_config(r.format, v_cfg), private.clean_blocks(v_blocks),
           case when r.n % 3 = 0 then 'https://picsum.photos/seed/kb-p-' || r.format || r.n || '/900/600' end,
           r.n % 5 <> 0, (array['after_entry', 'after_lock', 'after_result'])[(r.n - 1) % 3 + 1]
      from public.categories c where c.slug = r.cat
    returning * into strict v_pr;

    if v_choice then
      insert into public.prediction_options (prediction_id, option_text, display_order, image_url)
      select v_pr.id, o, i - 1, case when r.format = 'winner' and r.n % 5 = 1 then 'https://picsum.photos/seed/kb-p' || r.n || '-' || i || '/400/400' end
        from unnest(r.a) with ordinality as x(o, i);
    end if;

    if r.n = 30 then
      update public.predictions set resolution_note = 'DEMO: cancelled for testing.' where id = v_pr.id;
    elsif r.n = 29 then
      v_result := case r.format
        when 'custom' then (select jsonb_build_object('option_ids', jsonb_agg(o.id)) from public.prediction_options o where o.prediction_id = v_pr.id and o.display_order < 2)
        when 'exact_number' then jsonb_build_object('value', round((r.a[1]::numeric + r.a[2]::numeric) / 2))
        when 'numeric_range' then jsonb_build_object('value', round((r.a[1]::numeric + r.a[2]::numeric) / 2))
        when 'percentage' then '{"value": 42}'::jsonb
        when 'score' then '{"a": 2, "b": 1}'::jsonb
        when 'date' then jsonb_build_object('date', current_date + 5)
        when 'ranking' then jsonb_build_object('order', (select jsonb_agg(g order by g desc) from generate_series(0, cardinality(r.a) - 1) g))
        end;
      if not v_choice then
        v_result := private.prediction_value(v_pr, v_result, true);
      end if;
      update public.predictions
         set status = 'resolved', resolved_at = now(), resolved_value = v_result,
             resolved_option_id = case when v_choice and r.format <> 'custom' then
               (select o.id from public.prediction_options o where o.prediction_id = v_pr.id order by o.display_order limit 1) end,
             resolution_note = 'DEMO result for testing. Not a real outcome.'
       where id = v_pr.id;
    end if;
  end loop;
end
$do$;

-- ------------------------------------------------------ weekly challenge
do $do$
declare
  r record;
  v_ch uuid;
  v_q uuid;
begin
  insert into public.challenges (title, intro, opens_at, closes_at, status, eligibility, scoring_rules)
  values ('DEMO: {{CHALLENGE_TITLE}}', '{{CHALLENGE_INTRO}}', now() - interval '1 hour', now() + interval '7 days', 'published',
          'DEMO: for testing only.', 'One point for each right answer.')
  returning id into v_ch;
  for r in
    select f[1] as q, string_to_array(f[2], ';') as opts, f[3]::int as correct, ord
      from (select string_to_array(l, '|') as f, ord
              from regexp_split_to_table(btrim($demo$
{{QUESTIONS}}
$demo$, E' \r\n'), E'\r?\n') with ordinality as t(l, ord)) s
  loop
    insert into public.challenge_questions (challenge_id, position, question) values (v_ch, r.ord, r.q) returning id into v_q;
    insert into public.challenge_options (question_id, option_text, display_order)
    select v_q, o, i - 1 from unnest(r.opts) with ordinality as x(o, i);
    update public.challenge_questions
       set correct_option_id = (select id from public.challenge_options where question_id = v_q and display_order = r.correct)
     where id = v_q;
  end loop;
end
$do$;
