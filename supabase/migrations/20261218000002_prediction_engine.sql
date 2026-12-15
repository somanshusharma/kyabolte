-- KyaBolte: prediction formats.
-- Free to play with non-cash points only: no entry fee, stake or cash-out.
--
-- Choice formats keep using prediction_options (one option per entry):
--   choice        any 2 to 8 options
--   winner        2 or 3 sides of a match-up (a draw is an option)
--   yes_no        exactly 2 options
--   range_choice  ranges as options, for example "200 to 249 runs"
--   custom        2 to 8 options; at the result the admin may mark several as right
-- Answer formats store a validated answer (prediction_entries.answer):
--   exact_number  { value }        config { min, max, step, unit, tolerance }
--   numeric_range { low, high }    config { min, max, step, unit, max_width }
--   percentage    { value }        config { tolerance }
--   score         { a, b }         config { team_a, team_b, max, outcome_share }
--   date          { date }         config { min_date, max_date, tolerance_days }
--   ranking       { order: [i] }   config { items: [text] }
--
-- Scoring is done by the server when the admin records the verified result
-- and is printed on every slide (see the client's scoringRule()):
--   choice formats: full points for the right option (custom: any right option)
--   exact_number, date: full points if exact; half if within the tolerance
--   percentage: full points within the tolerance; half within twice the tolerance
--   numeric_range: if the result falls inside your range, points scaled from
--     full (a single value) down to half (the widest range allowed)
--   score: full points for the exact score; outcome_share % for the right result
--   ranking: points shared equally across positions, for each item in its place
--
-- Confidence (50 to 100) is recorded and shown on the recap. It does not change
-- points (calibrated scoring is a later, opt-in option).
--
-- How others predicted (reveal_crowd): after_entry (default, as before: once you
-- have predicted or entries lock), after_lock, or after_result.

alter table public.predictions
  add column if not exists format text not null default 'choice',
  add column if not exists config jsonb not null default '{}'::jsonb,
  add column if not exists content_blocks jsonb not null default '[]'::jsonb,
  add column if not exists image_url text,
  add column if not exists confidence_enabled boolean not null default true,
  add column if not exists reveal_crowd text not null default 'after_entry',
  add column if not exists resolved_value jsonb;

alter table public.predictions drop constraint if exists predictions_format_check;
alter table public.predictions add constraint predictions_format_check check (format in (
  'choice', 'winner', 'yes_no', 'range_choice', 'custom',
  'exact_number', 'numeric_range', 'percentage', 'score', 'date', 'ranking'));
alter table public.predictions drop constraint if exists predictions_reveal_crowd_check;
alter table public.predictions add constraint predictions_reveal_crowd_check check (reveal_crowd in ('after_entry', 'after_lock', 'after_result'));
alter table public.predictions drop constraint if exists predictions_config_check;
alter table public.predictions add constraint predictions_config_check
  check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 8000);
alter table public.predictions drop constraint if exists predictions_content_blocks_check;
alter table public.predictions add constraint predictions_content_blocks_check
  check (jsonb_typeof(content_blocks) = 'array' and pg_column_size(content_blocks) <= 40000);
alter table public.predictions drop constraint if exists predictions_image_url_check;
alter table public.predictions add constraint predictions_image_url_check
  check (image_url is null or image_url ~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])');

alter table public.prediction_options add column if not exists image_url text;
alter table public.prediction_options drop constraint if exists prediction_options_image_url_check;
alter table public.prediction_options add constraint prediction_options_image_url_check
  check (image_url is null or image_url ~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])');

alter table public.prediction_entries alter column option_id drop not null;
alter table public.prediction_entries
  add column if not exists answer jsonb,
  add column if not exists confidence smallint;
alter table public.prediction_entries drop constraint if exists prediction_entries_one_answer_check;
alter table public.prediction_entries add constraint prediction_entries_one_answer_check
  check ((option_id is null) <> (answer is null));
alter table public.prediction_entries drop constraint if exists prediction_entries_confidence_check;
alter table public.prediction_entries add constraint prediction_entries_confidence_check
  check (confidence is null or confidence in (50, 60, 70, 80, 90, 100));

-- Entries without an option still belong to a prediction.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'prediction_entries_prediction_id_fkey') then
    alter table public.prediction_entries
      add constraint prediction_entries_prediction_id_fkey foreign key (prediction_id) references public.predictions (id) on delete cascade;
  end if;
end;
$$;

-- ----------------------------------------------------------------- helpers

create or replace function private.prediction_is_choice(p_format text)
returns boolean language sql immutable set search_path = '' as $$
  select p_format in ('choice', 'winner', 'yes_no', 'range_choice', 'custom');
$$;

create or replace function private.num(p jsonb, p_key text, p_default numeric)
returns numeric language plpgsql immutable set search_path = '' as $$
begin
  if p -> p_key is null or jsonb_typeof(p -> p_key) = 'null' then
    if p_default is null then
      raise exception 'INVALID_CONFIG';
    end if;
    return p_default;
  end if;
  if jsonb_typeof(p -> p_key) <> 'number' or abs((p ->> p_key)::numeric) > 1000000000 then
    raise exception 'INVALID_CONFIG';
  end if;
  return (p ->> p_key)::numeric;
end;
$$;

-- Validates the settings of a format and fills in defaults.
create or replace function private.clean_prediction_config(p_format text, c jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_min numeric;
  v_max numeric;
  v_step numeric;
  v_unit text;
  v_a text;
  v_b text;
  v_from date;
  v_to date;
  v_items jsonb;
begin
  c := coalesce(c, '{}'::jsonb);
  if jsonb_typeof(c) <> 'object' then
    raise exception 'INVALID_CONFIG';
  end if;
  v_unit := nullif(left(btrim(coalesce(c ->> 'unit', '')), 20), '');

  if private.prediction_is_choice(p_format) then
    return case when p_format = 'range_choice' and v_unit is not null then jsonb_build_object('unit', v_unit) else '{}'::jsonb end;
  elsif p_format in ('exact_number', 'numeric_range') then
    v_min := private.num(c, 'min', null);
    v_max := private.num(c, 'max', null);
    v_step := private.num(c, 'step', 1);
    if v_max <= v_min or v_step <= 0 or v_step > v_max - v_min then
      raise exception 'INVALID_CONFIG';
    end if;
    if p_format = 'exact_number' then
      if private.num(c, 'tolerance', 0) < 0 then
        raise exception 'INVALID_CONFIG';
      end if;
      return jsonb_build_object('min', v_min, 'max', v_max, 'step', v_step, 'unit', v_unit, 'tolerance', private.num(c, 'tolerance', 0));
    end if;
    if private.num(c, 'max_width', (v_max - v_min) / 4) <= 0 then
      raise exception 'INVALID_CONFIG';
    end if;
    return jsonb_build_object('min', v_min, 'max', v_max, 'step', v_step, 'unit', v_unit,
                              'max_width', private.num(c, 'max_width', (v_max - v_min) / 4));
  elsif p_format = 'percentage' then
    if private.num(c, 'tolerance', 5) not between 1 and 50 then
      raise exception 'INVALID_CONFIG';
    end if;
    return jsonb_build_object('tolerance', private.num(c, 'tolerance', 5));
  elsif p_format = 'score' then
    v_a := btrim(coalesce(c ->> 'team_a', ''));
    v_b := btrim(coalesce(c ->> 'team_b', ''));
    if char_length(v_a) not between 1 and 40 or char_length(v_b) not between 1 and 40 or lower(v_a) = lower(v_b)
       or private.num(c, 'max', 20) not between 1 and 999 or private.num(c, 'max', 20) <> trunc(private.num(c, 'max', 20))
       or private.num(c, 'outcome_share', 30) not between 0 and 90 then
      raise exception 'INVALID_CONFIG';
    end if;
    return jsonb_build_object('team_a', v_a, 'team_b', v_b, 'max', private.num(c, 'max', 20),
                              'outcome_share', private.num(c, 'outcome_share', 30));
  elsif p_format = 'date' then
    if coalesce(c ->> 'min_date', '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(c ->> 'max_date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'INVALID_CONFIG';
    end if;
    v_from := (c ->> 'min_date')::date;
    v_to := (c ->> 'max_date')::date;
    if v_to <= v_from or v_to - v_from > 3660 or private.num(c, 'tolerance_days', 0) not between 0 and 60 then
      raise exception 'INVALID_CONFIG';
    end if;
    return jsonb_build_object('min_date', v_from, 'max_date', v_to, 'tolerance_days', private.num(c, 'tolerance_days', 0));
  elsif p_format = 'ranking' then
    v_items := c -> 'items';
    if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) not between 3 and 8
       or exists (select 1 from jsonb_array_elements(v_items) e
                   where jsonb_typeof(e) <> 'string' or char_length(btrim(e #>> '{}')) not between 1 and 60)
       or (select count(distinct lower(btrim(e #>> '{}'))) from jsonb_array_elements(v_items) e) <> jsonb_array_length(v_items) then
      raise exception 'INVALID_CONFIG';
    end if;
    return jsonb_build_object('items', (select jsonb_agg(btrim(e.value #>> '{}') order by e.ordinality)
                                          from jsonb_array_elements(v_items) with ordinality e));
  end if;
  raise exception 'INVALID_FORMAT';
end;
$$;

-- Validates an answer (p_result false) or a verified result (p_result true)
-- for an answer format and returns it in its stored shape. Answers must be
-- inside the configured range; results may fall anywhere.
create or replace function private.prediction_value(pr public.predictions, v jsonb, p_result boolean)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  c jsonb := pr.config;
  x numeric;
  y numeric;
  d date;
  n int;
  v_err text := case when p_result then 'INVALID_RESULT' else 'INVALID_ANSWER' end;
begin
  if v is null or jsonb_typeof(v) <> 'object' then
    raise exception '%', v_err;
  end if;

  if pr.format in ('exact_number', 'percentage') or (pr.format = 'numeric_range' and p_result) then
    if jsonb_typeof(v -> 'value') <> 'number' then
      raise exception '%', v_err;
    end if;
    x := (v ->> 'value')::numeric;
    if (pr.format = 'percentage' and x not between 0 and 100)
       or (not p_result and pr.format = 'exact_number' and x not between (c ->> 'min')::numeric and (c ->> 'max')::numeric)
       or abs(x) > 1000000000 then
      raise exception '%', v_err;
    end if;
    return jsonb_build_object('value', x);
  elsif pr.format = 'numeric_range' then
    if jsonb_typeof(v -> 'low') <> 'number' or jsonb_typeof(v -> 'high') <> 'number' then
      raise exception '%', v_err;
    end if;
    x := (v ->> 'low')::numeric;
    y := (v ->> 'high')::numeric;
    if x > y or x < (c ->> 'min')::numeric or y > (c ->> 'max')::numeric or y - x > (c ->> 'max_width')::numeric then
      raise exception '%', v_err;
    end if;
    return jsonb_build_object('low', x, 'high', y);
  elsif pr.format = 'score' then
    if jsonb_typeof(v -> 'a') <> 'number' or jsonb_typeof(v -> 'b') <> 'number' then
      raise exception '%', v_err;
    end if;
    x := (v ->> 'a')::numeric;
    y := (v ->> 'b')::numeric;
    if x <> trunc(x) or y <> trunc(y) or x < 0 or y < 0
       or (not p_result and (x > (c ->> 'max')::numeric or y > (c ->> 'max')::numeric)) or x > 9999 or y > 9999 then
      raise exception '%', v_err;
    end if;
    return jsonb_build_object('a', x::int, 'b', y::int);
  elsif pr.format = 'date' then
    if coalesce(v ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception '%', v_err;
    end if;
    begin
      d := (v ->> 'date')::date;
    exception when others then
      raise exception '%', v_err;
    end;
    if not p_result and (d < (c ->> 'min_date')::date or d > (c ->> 'max_date')::date) then
      raise exception '%', v_err;
    end if;
    return jsonb_build_object('date', d);
  elsif pr.format = 'ranking' then
    n := jsonb_array_length(c -> 'items');
    if jsonb_typeof(v -> 'order') <> 'array' or jsonb_array_length(v -> 'order') <> n
       or exists (select 1 from jsonb_array_elements(v -> 'order') e where jsonb_typeof(e) <> 'number')
       or (select array_agg(distinct (e #>> '{}')::numeric order by (e #>> '{}')::numeric) from jsonb_array_elements(v -> 'order') e)
          is distinct from (select array_agg(g::numeric order by g) from generate_series(0, n - 1) g) then
      raise exception '%', v_err;
    end if;
    return jsonb_build_object('order', (select jsonb_agg((e.value #>> '{}')::int order by e.ordinality)
                                          from jsonb_array_elements(v -> 'order') with ordinality e));
  end if;
  raise exception '%', v_err;
end;
$$;

-- Points for one entry, from the verified result stored on the prediction.
create or replace function private.prediction_points(pr public.predictions, p_option_id uuid, p_answer jsonb)
returns int language plpgsql immutable set search_path = '' as $$
declare
  c jsonb := pr.config;
  r jsonb := pr.resolved_value;
  v_tol numeric;
  v_diff numeric;
  v_right int;
  v_n int;
begin
  if pr.status <> 'resolved' then
    return 0;
  end if;
  if pr.format = 'custom' then
    return case when r ? 'option_ids' and (r -> 'option_ids') ? p_option_id::text then pr.points else 0 end;
  elsif private.prediction_is_choice(pr.format) then
    return case when p_option_id = pr.resolved_option_id then pr.points else 0 end;
  elsif p_answer is null or r is null then
    return 0;
  elsif pr.format in ('exact_number', 'date') then
    if pr.format = 'date' then
      v_diff := abs((p_answer ->> 'date')::date - (r ->> 'date')::date);
      v_tol := (c ->> 'tolerance_days')::numeric;
    else
      v_diff := abs((p_answer ->> 'value')::numeric - (r ->> 'value')::numeric);
      v_tol := (c ->> 'tolerance')::numeric;
    end if;
    return case when v_diff = 0 then pr.points when v_diff <= v_tol then ceil(pr.points / 2.0)::int else 0 end;
  elsif pr.format = 'percentage' then
    v_diff := abs((p_answer ->> 'value')::numeric - (r ->> 'value')::numeric);
    v_tol := (c ->> 'tolerance')::numeric;
    return case when v_diff <= v_tol then pr.points when v_diff <= 2 * v_tol then ceil(pr.points / 2.0)::int else 0 end;
  elsif pr.format = 'numeric_range' then
    if (r ->> 'value')::numeric between (p_answer ->> 'low')::numeric and (p_answer ->> 'high')::numeric then
      return greatest(1, round(pr.points * (1 - 0.5 * ((p_answer ->> 'high')::numeric - (p_answer ->> 'low')::numeric)
                                                 / (c ->> 'max_width')::numeric)))::int;
    end if;
    return 0;
  elsif pr.format = 'score' then
    if (p_answer ->> 'a')::int = (r ->> 'a')::int and (p_answer ->> 'b')::int = (r ->> 'b')::int then
      return pr.points;
    elsif sign((p_answer ->> 'a')::int - (p_answer ->> 'b')::int) = sign((r ->> 'a')::int - (r ->> 'b')::int) then
      return round(pr.points * (c ->> 'outcome_share')::numeric / 100)::int;
    end if;
    return 0;
  elsif pr.format = 'ranking' then
    v_n := jsonb_array_length(r -> 'order');
    select count(*) into v_right
      from jsonb_array_elements(p_answer -> 'order') with ordinality a
      join jsonb_array_elements(r -> 'order') with ordinality b on a.ordinality = b.ordinality and a.value = b.value;
    return round(pr.points * v_right::numeric / v_n)::int;
  end if;
  return 0;
end;
$$;

-- How everyone predicted, in a shape that suits the format. Never per person.
create or replace function private.prediction_crowd(pr public.predictions)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_n int;
  v jsonb;
begin
  select count(*) into v_n from public.prediction_entries e where e.prediction_id = pr.id;
  if private.prediction_is_choice(pr.format) then
    return jsonb_build_object('kind', 'choice', 'n', v_n, 'counts', coalesce((
      select jsonb_object_agg(o.id, (select count(*) from public.prediction_entries e where e.option_id = o.id))
        from public.prediction_options o where o.prediction_id = pr.id), '{}'::jsonb));
  elsif pr.format in ('exact_number', 'numeric_range', 'percentage', 'date') then
    select jsonb_build_object(
             'p25', percentile_cont(0.25) within group (order by x),
             'median', percentile_cont(0.5) within group (order by x),
             'p75', percentile_cont(0.75) within group (order by x))
      into v
      from (select case pr.format
                     when 'numeric_range' then ((e.answer ->> 'low')::numeric + (e.answer ->> 'high')::numeric) / 2
                     when 'date' then ((e.answer ->> 'date')::date - date '2000-01-01')::numeric
                     else (e.answer ->> 'value')::numeric end as x
              from public.prediction_entries e where e.prediction_id = pr.id and e.answer is not null) s;
    if pr.format = 'date' and v_n > 0 then
      v := jsonb_build_object(
        'p25', date '2000-01-01' + round((v ->> 'p25')::numeric)::int,
        'median', date '2000-01-01' + round((v ->> 'median')::numeric)::int,
        'p75', date '2000-01-01' + round((v ->> 'p75')::numeric)::int);
    elsif v_n > 0 then
      v := jsonb_build_object('p25', round((v ->> 'p25')::numeric, 2), 'median', round((v ->> 'median')::numeric, 2),
                              'p75', round((v ->> 'p75')::numeric, 2));
    end if;
    return jsonb_build_object('kind', 'numbers', 'n', v_n) || coalesce(v, '{}'::jsonb);
  elsif pr.format = 'score' then
    return jsonb_build_object('kind', 'score', 'n', v_n,
      'a_win', (select count(*) from public.prediction_entries e where e.prediction_id = pr.id and (e.answer ->> 'a')::int > (e.answer ->> 'b')::int),
      'draw', (select count(*) from public.prediction_entries e where e.prediction_id = pr.id and (e.answer ->> 'a')::int = (e.answer ->> 'b')::int),
      'b_win', (select count(*) from public.prediction_entries e where e.prediction_id = pr.id and (e.answer ->> 'a')::int < (e.answer ->> 'b')::int),
      'top', coalesce((select jsonb_agg(jsonb_build_object('a', t.a, 'b', t.b, 'n', t.n) order by t.n desc, t.a, t.b)
                         from (select (e.answer ->> 'a')::int as a, (e.answer ->> 'b')::int as b, count(*) as n
                                 from public.prediction_entries e where e.prediction_id = pr.id
                                group by 1, 2 order by 3 desc, 1, 2 limit 3) t), '[]'::jsonb));
  elsif pr.format = 'ranking' then
    return jsonb_build_object('kind', 'ranking', 'n', v_n,
      'avg_position', coalesce((select jsonb_agg(t.avg_pos order by t.item)
                                  from (select (pos.value #>> '{}')::int as item, round(avg(pos.ordinality), 2) as avg_pos
                                          from public.prediction_entries e,
                                               jsonb_array_elements(e.answer -> 'order') with ordinality pos
                                         where e.prediction_id = pr.id
                                         group by 1) t), '[]'::jsonb));
  end if;
  return jsonb_build_object('kind', 'none', 'n', v_n);
end;
$$;

-- ------------------------------------------------------ prediction JSON

create or replace function private.prediction_json(pr public.predictions, p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  with me as (
    select e.option_id, e.answer, e.confidence, e.points_awarded, e.created_at from public.prediction_entries e
     where e.prediction_id = pr.id and e.user_id = p_uid
  ),
  st as (
    select case when pr.status = 'open' and pr.closes_at > now() then 'open'
                when pr.status = 'open' then 'locked'
                else pr.status end as state
  ),
  vis as (
    select case pr.reveal_crowd
             when 'after_lock' then st.state <> 'open'
             when 'after_result' then st.state = 'resolved'
             else exists (select 1 from me) or st.state <> 'open'
           end as crowd
      from st
  )
  select jsonb_build_object(
    'id', pr.id,
    'slug', pr.slug,
    'question', pr.question,
    'details', pr.details,
    'format', pr.format,
    'config', pr.config,
    'content_blocks', pr.content_blocks,
    'image_url', pr.image_url,
    'confidence_enabled', pr.confidence_enabled,
    'reveal_crowd', pr.reveal_crowd,
    'category', (select jsonb_build_object('slug', c.slug, 'name', c.name) from public.categories c where c.id = pr.category_id),
    'closes_at', pr.closes_at,
    'state', st.state,
    'points', pr.points,
    'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text, 'image_url', o.image_url)
                                          order by o.display_order, o.id)
                           from public.prediction_options o where o.prediction_id = pr.id), '[]'::jsonb),
    'entries', (select count(*) from public.prediction_entries e where e.prediction_id = pr.id),
    -- The crowd is shown only when the prediction's reveal rule allows it.
    'counts', case when sh.crowd and private.prediction_is_choice(pr.format) then coalesce((
                select jsonb_object_agg(o.id, (select count(*) from public.prediction_entries e where e.option_id = o.id))
                  from public.prediction_options o where o.prediction_id = pr.id), '{}'::jsonb) end,
    'crowd', case when sh.crowd then private.prediction_crowd(pr) end,
    'my_option_id', (select option_id from me),
    'my_answer', (select answer from me),
    'my_confidence', (select confidence from me),
    'my_points', (select points_awarded from me),
    'predicted_at', (select created_at from me),
    'resolved_option_id', case when pr.status = 'resolved' then pr.resolved_option_id end,
    'resolved_value', case when pr.status = 'resolved' then pr.resolved_value end,
    'resolution_note', case when pr.status in ('resolved', 'void') then pr.resolution_note end,
    'resolution_source', case when pr.status = 'resolved' then pr.resolution_source end,
    'resolved_at', pr.resolved_at
  )
  from st, vis sh;
$$;

-- One prediction per person, before the deadline, never edited afterwards.
-- Choice formats send p_option_id; answer formats send p_answer.
drop function if exists public.submit_prediction(uuid, uuid);
create or replace function public.submit_prediction(p_prediction_id uuid, p_option_id uuid default null,
                                                    p_answer jsonb default null, p_confidence int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_pr public.predictions;
  v_answer jsonb;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  select * into v_pr from public.predictions where id = p_prediction_id and status <> 'draft';
  if not found then
    raise exception 'PREDICTION_NOT_FOUND';
  end if;
  if v_pr.status <> 'open' or v_pr.closes_at <= now() then
    raise exception 'PREDICTION_LOCKED';
  end if;
  if private.prediction_is_choice(v_pr.format) then
    if p_option_id is null or not exists (select 1 from public.prediction_options o where o.id = p_option_id and o.prediction_id = p_prediction_id) then
      raise exception 'INVALID_OPTION';
    end if;
  else
    if p_option_id is not null then
      raise exception 'INVALID_OPTION';
    end if;
    v_answer := private.prediction_value(v_pr, p_answer, false);
  end if;
  if p_confidence is not null and (not v_pr.confidence_enabled or p_confidence not in (50, 60, 70, 80, 90, 100)) then
    raise exception 'INVALID_CONFIDENCE';
  end if;
  if exists (select 1 from public.prediction_entries e where e.prediction_id = p_prediction_id and e.user_id = v_uid) then
    raise exception 'ALREADY_PREDICTED';
  end if;
  insert into public.prediction_entries (prediction_id, user_id, option_id, answer, confidence)
  values (p_prediction_id, v_uid, case when v_answer is null then p_option_id end, v_answer, p_confidence);
  return private.prediction_json(v_pr, v_uid);
end;
$$;

-- --------------------------------------------------------------- admin

create or replace function public.admin_list_predictions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(private.prediction_json(pr, null) || jsonb_build_object(
             'status', pr.status, 'category_id', pr.category_id, 'resolved_value', pr.resolved_value,
             'crowd', private.prediction_crowd(pr),
             'counts', (select coalesce(jsonb_object_agg(o.id, (select count(*) from public.prediction_entries e where e.option_id = o.id)), '{}'::jsonb)
                          from public.prediction_options o where o.prediction_id = pr.id))
           order by pr.created_at desc)
      from public.predictions pr), '[]'::jsonb);
end;
$$;

-- p: { id?, question, details, category_id, closes_at, points, status: draft|open,
--      format, config, content_blocks, image_url, confidence_enabled, reveal_crowd,
--      options: [{ id?, text, image_url? }] }  (options only for choice formats)
-- Once people have predicted, the question, points, format, settings and
-- options are locked; the deadline, details, blocks and image can still change.
create or replace function public.admin_save_prediction(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_question text := btrim(coalesce(p ->> 'question', ''));
  v_details text := nullif(btrim(coalesce(p ->> 'details', '')), '');
  v_category uuid := nullif(p ->> 'category_id', '')::uuid;
  v_closes timestamptz := nullif(p ->> 'closes_at', '')::timestamptz;
  v_points int := coalesce(nullif(p ->> 'points', '')::int, 10);
  v_status text := coalesce(nullif(p ->> 'status', ''), 'draft');
  v_format text := coalesce(nullif(p ->> 'format', ''), 'choice');
  v_options jsonb := coalesce(p -> 'options', '[]'::jsonb);
  v_image text := nullif(btrim(coalesce(p ->> 'image_url', '')), '');
  v_reveal text := coalesce(nullif(p ->> 'reveal_crowd', ''), 'after_entry');
  v_confidence boolean := coalesce((p ->> 'confidence_enabled')::boolean, true);
  v_config jsonb;
  v_blocks jsonb;
  v_count int;
  v_existing public.predictions;
  v_has_entries boolean := false;
  v_slug text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if char_length(v_question) not between 5 and 200 then
    raise exception 'INVALID_QUESTION';
  end if;
  if v_format not in ('choice', 'winner', 'yes_no', 'range_choice', 'custom',
                      'exact_number', 'numeric_range', 'percentage', 'score', 'date', 'ranking') then
    raise exception 'INVALID_FORMAT';
  end if;
  v_config := private.clean_prediction_config(v_format, p -> 'config');
  v_blocks := private.clean_blocks(p -> 'content_blocks');

  if private.prediction_is_choice(v_format) then
    v_count := case when jsonb_typeof(v_options) = 'array' then jsonb_array_length(v_options) else 0 end;
    if v_count not between (case v_format when 'yes_no' then 2 else 2 end) and (case v_format when 'yes_no' then 2 when 'winner' then 3 else 8 end)
       or exists (select 1 from jsonb_array_elements(v_options) e where char_length(btrim(coalesce(e ->> 'text', ''))) not between 1 and 80)
       or exists (select 1 from jsonb_array_elements(v_options) e
                   where nullif(btrim(coalesce(e ->> 'image_url', '')), '') is not null and not private.media_url_ok(btrim(e ->> 'image_url')))
       or (select count(distinct lower(btrim(e ->> 'text'))) from jsonb_array_elements(v_options) e) <> v_count then
      raise exception 'INVALID_OPTIONS';
    end if;
  else
    v_options := '[]'::jsonb;
  end if;
  if v_status not in ('draft', 'open') then
    raise exception 'INVALID_STATUS';
  end if;
  if v_closes is null or (v_status = 'open' and v_closes <= now()) then
    raise exception 'INVALID_DEADLINE';
  end if;
  if v_points not between 1 and 1000 then
    raise exception 'INVALID_POINTS';
  end if;
  if v_category is not null and not exists (select 1 from public.categories where id = v_category) then
    raise exception 'INVALID_CATEGORY';
  end if;
  if v_image is not null and not private.media_url_ok(v_image) then
    raise exception 'INVALID_MEDIA';
  end if;
  if v_reveal not in ('after_entry', 'after_lock', 'after_result') then
    raise exception 'INVALID_REVEAL';
  end if;

  if v_id is null then
    v_slug := private.slugify(v_question);
    insert into public.predictions (slug, question, details, category_id, closes_at, points, status, created_by, format, config,
                                    content_blocks, image_url, confidence_enabled, reveal_crowd)
    values (v_slug, v_question, v_details, v_category, v_closes, v_points, v_status, auth.uid(), v_format, v_config,
            v_blocks, v_image, v_confidence, v_reveal)
    returning id into v_id;
  else
    select * into v_existing from public.predictions where id = v_id for update;
    if not found then
      raise exception 'PREDICTION_NOT_FOUND';
    end if;
    if v_existing.status in ('resolved', 'void') then
      raise exception 'PREDICTION_RESOLVED';
    end if;
    v_has_entries := exists (select 1 from public.prediction_entries where prediction_id = v_id);
    if v_has_entries and (
         v_question <> v_existing.question or v_points <> v_existing.points
         or v_format <> v_existing.format or v_config is distinct from v_existing.config
         or (v_confidence and not v_existing.confidence_enabled)
         or (select jsonb_agg(jsonb_build_object('id', o.id::text, 'text', o.option_text) order by o.id::text)
               from public.prediction_options o where o.prediction_id = v_id)
            is distinct from
            (select jsonb_agg(jsonb_build_object('id', coalesce(e ->> 'id', ''), 'text', btrim(e ->> 'text')) order by coalesce(e ->> 'id', ''))
               from jsonb_array_elements(v_options) e)) then
      raise exception 'PREDICTION_HAS_ENTRIES';
    end if;
    update public.predictions
       set question = v_question, details = v_details, category_id = v_category, closes_at = v_closes, points = v_points,
           status = v_status, format = v_format, config = v_config, content_blocks = v_blocks, image_url = v_image,
           confidence_enabled = v_confidence, reveal_crowd = v_reveal, updated_at = now()
     where id = v_id
    returning slug into v_slug;
    if not v_has_entries then
      delete from public.prediction_options where prediction_id = v_id;
    end if;
  end if;

  if not v_has_entries then
    insert into public.prediction_options (prediction_id, option_text, display_order, image_url)
    select v_id, btrim(e.val ->> 'text'), e.ord - 1, nullif(btrim(coalesce(e.val ->> 'image_url', '')), '')
      from jsonb_array_elements(v_options) with ordinality as e(val, ord);
  end if;
  return jsonb_build_object('id', v_id, 'slug', v_slug);
end;
$$;

-- Records the verified outcome after the deadline, awards points and tells entrants.
--   choice formats: p_option_id (custom may instead give p_value { option_ids: [...] })
--   answer formats: p_value in the format's result shape
drop function if exists public.admin_resolve_prediction(uuid, uuid, text, text);
create or replace function public.admin_resolve_prediction(p_prediction_id uuid, p_option_id uuid, p_note text,
                                                           p_source text default null, p_value jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pr public.predictions;
  v_source text := nullif(btrim(coalesce(p_source, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_value jsonb;
  v_ids jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_pr from public.predictions where id = p_prediction_id for update;
  if not found then
    raise exception 'PREDICTION_NOT_FOUND';
  end if;
  if v_pr.status <> 'open' then
    raise exception 'PREDICTION_RESOLVED';
  end if;
  if v_pr.closes_at > now() then
    raise exception 'PREDICTION_NOT_LOCKED';
  end if;
  if v_note is null or char_length(v_note) > 400 then
    raise exception 'RESOLUTION_NOTE_REQUIRED';
  end if;
  if v_source is not null and v_source !~ '^https://' then
    raise exception 'INVALID_SOURCE';
  end if;

  if v_pr.format = 'custom' then
    v_ids := case when p_option_id is not null then jsonb_build_array(p_option_id::text) else p_value -> 'option_ids' end;
    if jsonb_typeof(v_ids) <> 'array' or jsonb_array_length(v_ids) = 0
       or exists (select 1 from jsonb_array_elements_text(v_ids) i
                   where not exists (select 1 from public.prediction_options o where o.prediction_id = p_prediction_id and o.id::text = i)) then
      raise exception 'INVALID_OPTION';
    end if;
    v_value := jsonb_build_object('option_ids', (select jsonb_agg(distinct i) from jsonb_array_elements_text(v_ids) i));
    p_option_id := case when jsonb_array_length(v_value -> 'option_ids') = 1 then (v_value -> 'option_ids' ->> 0)::uuid end;
  elsif private.prediction_is_choice(v_pr.format) then
    if p_option_id is null or not exists (select 1 from public.prediction_options where id = p_option_id and prediction_id = p_prediction_id) then
      raise exception 'INVALID_OPTION';
    end if;
  else
    v_value := private.prediction_value(v_pr, p_value, true);
    p_option_id := null;
  end if;

  update public.predictions
     set status = 'resolved', resolved_option_id = p_option_id, resolved_value = v_value, resolution_note = v_note,
         resolution_source = v_source, resolved_at = now(), updated_at = now()
   where id = p_prediction_id
  returning * into v_pr;
  update public.prediction_entries
     set points_awarded = private.prediction_points(v_pr, option_id, answer)
   where prediction_id = p_prediction_id;

  insert into public.notifications (user_id, kind, title, body, link)
  select e.user_id, 'prediction',
         case when e.points_awarded >= v_pr.points then 'You called it! +' || e.points_awarded || ' points'
              when e.points_awarded > 0 then 'Close call! +' || e.points_awarded || ' points'
              else 'Prediction result is in' end,
         left(v_pr.question, 200), '/predict/' || v_pr.slug
    from public.prediction_entries e where e.prediction_id = p_prediction_id;
end;
$$;

-- The audit log also records a result value (for answer formats) or several right options.
create or replace function private.audit_predictions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.audit('prediction.created', 'prediction', new.id, jsonb_build_object('question', new.question, 'status', new.status));
  elsif tg_op = 'DELETE' then
    perform private.audit('prediction.deleted', 'prediction', old.id, jsonb_build_object('question', old.question));
    return old;
  elsif new.status is distinct from old.status then
    perform private.audit('prediction.' || new.status, 'prediction', new.id, jsonb_build_object(
      'question', new.question, 'from', old.status,
      'resolved_option_id', new.resolved_option_id,
      'resolved_option', (select o.option_text from public.prediction_options o where o.id = new.resolved_option_id),
      'resolved_value', new.resolved_value,
      'note', new.resolution_note, 'source', new.resolution_source));
  elsif new.closes_at is distinct from old.closes_at then
    perform private.audit('prediction.deadline_changed', 'prediction', new.id, jsonb_build_object('from', old.closes_at, 'to', new.closes_at));
  end if;
  return new;
end;
$$;

-- Your data download includes answers to the new formats and your confidence.
create or replace function public.get_my_data()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select jsonb_build_object('display_name', display_name, 'created_at', created_at, 'is_guest', is_anonymous)
                  from public.profiles where id = auth.uid()),
    'votes', coalesce((select jsonb_agg(jsonb_build_object('question', p.question, 'answer', o.option_text, 'at', v.created_at))
                         from public.votes v join public.polls p on p.id = v.poll_id join public.poll_options o on o.id = v.option_id
                        where v.user_id = auth.uid()), '[]'::jsonb),
    'povs', coalesce((select jsonb_agg(jsonb_build_object('question', p.question, 'text', v.body, 'at', v.created_at))
                        from public.povs v join public.polls p on p.id = v.poll_id where v.user_id = auth.uid()), '[]'::jsonb),
    'likes', coalesce((select jsonb_agg(p.question) from public.poll_likes l join public.polls p on p.id = l.poll_id where l.user_id = auth.uid()), '[]'::jsonb),
    'saved', coalesce((select jsonb_agg(p.question) from public.poll_saves s join public.polls p on p.id = s.poll_id where s.user_id = auth.uid()), '[]'::jsonb),
    'predictions', coalesce((select jsonb_agg(jsonb_build_object('question', pr.question, 'answer', coalesce(to_jsonb(o.option_text), e.answer),
                                                                 'confidence', e.confidence, 'points', e.points_awarded, 'at', e.created_at))
                               from public.prediction_entries e join public.predictions pr on pr.id = e.prediction_id
                               left join public.prediction_options o on o.id = e.option_id where e.user_id = auth.uid()), '[]'::jsonb),
    'challenges', coalesce((select jsonb_agg(jsonb_build_object('challenge', c.title, 'score', e.score, 'at', e.submitted_at))
                              from public.challenge_entries e join public.challenges c on c.id = e.challenge_id where e.user_id = auth.uid()), '[]'::jsonb)
  )
  where auth.uid() is not null;
$$;

-- ------------------------------------------------------------------ grants

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.submit_prediction(uuid, uuid, jsonb, int),
  public.admin_resolve_prediction(uuid, uuid, text, text, jsonb)
from public, anon, authenticated;
grant execute on function public.submit_prediction(uuid, uuid, jsonb, int) to authenticated;
grant execute on function public.admin_resolve_prediction(uuid, uuid, text, text, jsonb) to authenticated;
