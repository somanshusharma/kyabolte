-- KyaBolte: Business Insights Studio (admin dashboard phases 4 and 5).
--
-- Principles
--   * Research data lives in its own tables. It never touches organic polls,
--     votes or their counts, so no client can influence organic results.
--   * Every public survey carries a sponsor label, shown to respondents.
--   * Clients (business accounts) read only their own projects, only through
--     functions that check client_access, and only aggregated numbers. They
--     have no direct table access and no access to platform analytics.
--   * Breakdowns by segment hide any group smaller than 30 responses.
--   * Reports freeze the computed numbers at generation time. Written notes and
--     an optional AI summary are stored separately and labelled as such.

-- ------------------------------------------------------------------- tables

create table if not exists public.business_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  industry text not null default '' check (char_length(industry) <= 80),
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  contact_email text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  notes text not null default '' check (char_length(notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Which signed-in accounts may see which client's projects in the client portal.
create table if not exists public.client_access (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.business_clients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (client_id, user_id)
);
create index if not exists client_access_user_idx on public.client_access (user_id);

create table if not exists public.research_projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.business_clients (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  industry text not null default '' check (char_length(industry) <= 80),
  objective text not null default '' check (char_length(objective) <= 2000),
  target_audience text not null default '' check (char_length(target_audience) <= 1000),
  geography text not null default '' check (char_length(geography) <= 300),
  start_at timestamptz,
  end_at timestamptz,
  response_target int not null default 0 check (response_target between 0 and 10000000),
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'completed', 'report_generated')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint research_dates_ordered check (start_at is null or end_at is null or end_at > start_at)
);
create index if not exists research_projects_client_idx on public.research_projects (client_id);
create index if not exists research_projects_status_idx on public.research_projects (status, end_at);

create table if not exists public.research_surveys (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.research_projects (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  intro text not null default '' check (char_length(intro) <= 1000),
  slug text not null unique,
  -- Shown to every respondent, for example "Sponsored research by Acme Foods".
  sponsor_label text not null check (char_length(btrim(sponsor_label)) between 2 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists research_surveys_project_idx on public.research_surveys (project_id);

create table if not exists public.research_questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.research_surveys (id) on delete cascade,
  position int not null default 0,
  kind text not null check (kind in ('yes_no', 'single_choice', 'multi_choice', 'rating', 'preference')),
  prompt text not null check (char_length(btrim(prompt)) between 3 and 300),
  -- [{ "id": "a1b2c3d4", "text": "..." }]; empty for rating questions.
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  rating_max int check (rating_max in (5, 10)),
  required boolean not null default true,
  -- The answer used to break down the other questions (for example region or age band).
  is_segment boolean not null default false,
  constraint rating_has_scale check ((kind = 'rating') = (rating_max is not null)),
  constraint segment_is_choice check (not is_segment or kind in ('yes_no', 'single_choice'))
);
create index if not exists research_questions_survey_idx on public.research_questions (survey_id, position);
create unique index if not exists research_questions_one_segment on public.research_questions (survey_id) where is_segment;

-- One submission per respondent per survey. Deleting a survey or project that
-- has responses is refused (restrict), so research data is never lost by accident.
create table if not exists public.research_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.research_surveys (id) on delete restrict,
  project_id uuid not null references public.research_projects (id) on delete restrict,
  respondent_id uuid references auth.users (id) on delete set null,
  ip_hash text,
  created_at timestamptz not null default now(),
  unique (survey_id, respondent_id)
);
create index if not exists research_responses_project_idx on public.research_responses (project_id, created_at);
create index if not exists research_responses_ip_idx on public.research_responses (ip_hash, created_at);

create table if not exists public.research_answers (
  id bigint generated always as identity primary key,
  response_id uuid not null references public.research_responses (id) on delete cascade,
  question_id uuid not null references public.research_questions (id) on delete restrict,
  option_id text,
  rating int,
  -- Preference questions: 1 is the most preferred.
  rank int,
  constraint answer_has_value check (option_id is not null or rating is not null)
);
create index if not exists research_answers_question_idx on public.research_answers (question_id, option_id);
create index if not exists research_answers_response_idx on public.research_answers (response_id);

create table if not exists public.research_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.research_projects (id) on delete cascade,
  version int not null,
  title text not null check (char_length(btrim(title)) between 3 and 200),
  -- Every number in the report, computed from stored responses at generation time.
  snapshot jsonb not null,
  -- Written by a person; shown under "Analyst notes" and "Conclusion".
  analyst_notes text not null default '' check (char_length(analyst_notes) <= 6000),
  conclusion text not null default '' check (char_length(conclusion) <= 4000),
  -- Optional, generated from the snapshot only; always shown as an AI interpretation.
  ai_summary text check (char_length(ai_summary) <= 8000),
  ai_model text,
  ai_generated_at timestamptz,
  share_token text unique,
  share_expires_at timestamptz,
  generated_by uuid references auth.users (id) on delete set null,
  generated_at timestamptz not null default now(),
  unique (project_id, version)
);

-- ------------------------------------------------------------------ helpers

create or replace function private.has_client_access(p_client_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.client_access a where a.client_id = p_client_id and a.user_id = auth.uid());
$$;

create or replace function private.project_accepting(p public.research_projects)
returns boolean language sql stable set search_path = '' as $$
  select p.status = 'active' and (p.start_at is null or p.start_at <= now()) and (p.end_at is null or p.end_at > now());
$$;

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists business_clients_touch on public.business_clients;
create trigger business_clients_touch before update on public.business_clients
  for each row execute function private.touch_updated_at();
drop trigger if exists research_surveys_touch on public.research_surveys;
create trigger research_surveys_touch before update on public.research_surveys
  for each row execute function private.touch_updated_at();

-- Status rules: a project goes live only with a survey that has questions, and
-- "report generated" only once a report exists.
create or replace function private.research_projects_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    if not exists (select 1 from public.research_surveys s join public.research_questions q on q.survey_id = s.id
                    where s.project_id = new.id) then
      raise exception 'PROJECT_NOT_READY';
    end if;
    if new.end_at is not null and new.end_at <= now() then
      raise exception 'PROJECT_ENDED';
    end if;
  end if;
  if new.status = 'report_generated' and not exists (select 1 from public.research_reports r where r.project_id = new.id) then
    raise exception 'NO_REPORT';
  end if;
  return new;
end;
$$;

drop trigger if exists research_projects_guard on public.research_projects;
create trigger research_projects_guard before insert or update on public.research_projects
  for each row execute function private.research_projects_guard();

-- Questions are frozen once a survey has responses.
create or replace function private.research_questions_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_survey uuid := case when tg_op = 'DELETE' then old.survey_id else new.survey_id end;
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.research_surveys s where s.id = v_survey) then
    return old;
  end if;
  if exists (select 1 from public.research_responses r where r.survey_id = v_survey) then
    raise exception 'SURVEY_HAS_RESPONSES';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists research_questions_guard on public.research_questions;
create trigger research_questions_guard before insert or update or delete on public.research_questions
  for each row execute function private.research_questions_guard();

-- --------------------------------------------------------------- aggregation

-- Results of one question. Percentages are of people who answered it; for
-- multiple choice they can add up to more than 100.
create or replace function private.question_results(p_question_id uuid, p_segment_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q public.research_questions;
  v_answered int;
  v_result jsonb;
begin
  select * into q from public.research_questions where id = p_question_id;
  select count(distinct a.response_id) into v_answered from public.research_answers a where a.question_id = q.id;

  v_result := jsonb_build_object('id', q.id, 'prompt', q.prompt, 'kind', q.kind, 'required', q.required,
                                 'is_segment', q.is_segment, 'rating_max', q.rating_max, 'answered', v_answered);

  if q.kind in ('yes_no', 'single_choice', 'multi_choice') then
    v_result := v_result || jsonb_build_object(
      'options', (
        select coalesce(jsonb_agg(jsonb_build_object('id', o.val ->> 'id', 'text', o.val ->> 'text', 'count', c.n,
                 'pct', case when v_answered > 0 then round(c.n * 100.0 / v_answered, 1) else 0 end) order by o.ord), '[]'::jsonb)
          from jsonb_array_elements(q.options) with ordinality o(val, ord)
          cross join lateral (select count(*) as n from public.research_answers a
                               where a.question_id = q.id and a.option_id = o.val ->> 'id') c),
      'daily', (
        select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'counts', d.counts) order by d.day), '[]'::jsonb)
          from (select x.day, jsonb_object_agg(x.option_id, x.n) as counts
                  from (select private.ist_day(r.created_at) as day, a.option_id, count(*) as n
                          from public.research_answers a join public.research_responses r on r.id = a.response_id
                         where a.question_id = q.id group by 1, 2) x
                 group by x.day) d));
  elsif q.kind = 'preference' then
    v_result := v_result || jsonb_build_object(
      'options', (
        select coalesce(jsonb_agg(jsonb_build_object('id', o.val ->> 'id', 'text', o.val ->> 'text',
                 'first_choice', c.first_n,
                 'pct', case when v_answered > 0 then round(c.first_n * 100.0 / v_answered, 1) else 0 end,
                 'avg_rank', c.avg_rank) order by o.ord), '[]'::jsonb)
          from jsonb_array_elements(q.options) with ordinality o(val, ord)
          cross join lateral (select count(*) filter (where a.rank = 1) as first_n, round(avg(a.rank), 2) as avg_rank
                                from public.research_answers a
                               where a.question_id = q.id and a.option_id = o.val ->> 'id') c));
  else
    v_result := v_result || jsonb_build_object(
      'average', (select round(avg(a.rating), 2) from public.research_answers a where a.question_id = q.id),
      'distribution', (
        select jsonb_agg(jsonb_build_object('value', g.v,
                 'count', (select count(*) from public.research_answers a where a.question_id = q.id and a.rating = g.v)) order by g.v)
          from generate_series(1, q.rating_max) g(v)));
  end if;

  -- Breakdown by the segment question. Groups under 30 answers are withheld.
  if p_segment_id is not null and p_segment_id <> q.id and q.kind <> 'preference' then
    v_result := v_result || jsonb_build_object('segments', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', so.val ->> 'id', 'text', so.val ->> 'text', 'n', g.n, 'suppressed', g.n < 30,
               'options', case when g.n >= 30 and q.kind <> 'rating' then (
                   select jsonb_agg(jsonb_build_object('id', o.val ->> 'id',
                            'pct', round((select count(*) from public.research_answers a
                                           join public.research_answers s on s.response_id = a.response_id
                                                and s.question_id = p_segment_id and s.option_id = so.val ->> 'id'
                                          where a.question_id = q.id and a.option_id = o.val ->> 'id') * 100.0 / g.n, 1))
                          order by o.ord)
                     from jsonb_array_elements(q.options) with ordinality o(val, ord)) end,
               'average', case when g.n >= 30 and q.kind = 'rating' then (
                   select round(avg(a.rating), 2) from public.research_answers a
                     join public.research_answers s on s.response_id = a.response_id
                          and s.question_id = p_segment_id and s.option_id = so.val ->> 'id'
                    where a.question_id = q.id) end)
             order by so.ord), '[]'::jsonb)
        from public.research_questions sq
        cross join lateral jsonb_array_elements(sq.options) with ordinality so(val, ord)
        cross join lateral (
          select count(distinct a.response_id) as n
            from public.research_answers a
            join public.research_answers s on s.response_id = a.response_id
                 and s.question_id = p_segment_id and s.option_id = so.val ->> 'id'
           where a.question_id = q.id) g
       where sq.id = p_segment_id));
  end if;
  return v_result;
end;
$$;

create or replace function private.survey_results(p_survey_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'title', s.title, 'slug', s.slug, 'sponsor_label', s.sponsor_label,
    'responses', (select count(*) from public.research_responses r where r.survey_id = s.id),
    'segment_question_id', (select q.id from public.research_questions q where q.survey_id = s.id and q.is_segment),
    'questions', coalesce((
      select jsonb_agg(private.question_results(q.id,
               (select sq.id from public.research_questions sq where sq.survey_id = s.id and sq.is_segment)) order by q.position, q.id)
        from public.research_questions q where q.survey_id = s.id), '[]'::jsonb))
  from public.research_surveys s where s.id = p_survey_id;
$$;

-- Everything known about a project's results. Used by admin screens, the client
-- portal and report generation, so all three always agree.
create or replace function private.project_results(p_project_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with resp as (select r.created_at from public.research_responses r where r.project_id = p_project_id)
  select jsonb_build_object(
    'project', jsonb_build_object(
      'id', p.id, 'title', p.title, 'industry', p.industry, 'objective', p.objective,
      'target_audience', p.target_audience, 'geography', p.geography, 'start_at', p.start_at, 'end_at', p.end_at,
      'response_target', p.response_target, 'status', p.status, 'accepting', private.project_accepting(p),
      'client', (select jsonb_build_object('id', c.id, 'name', c.name, 'industry', c.industry)
                   from public.business_clients c where c.id = p.client_id)),
    'responses', (select count(*) from resp),
    'first_response_at', (select min(created_at) from resp),
    'last_response_at', (select max(created_at) from resp),
    -- Worst-case 95% margin of error in percentage points, for a simple random sample.
    'moe_95', (select case when count(*) > 0 then round((98 / sqrt(count(*)))::numeric, 1) end from resp),
    'min_segment', 30,
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'n', d.n) order by d.day)
        from (select private.ist_day(created_at) as day, count(*) as n from resp group by 1) d), '[]'::jsonb),
    'surveys', coalesce((
      select jsonb_agg(private.survey_results(s.id) order by s.created_at)
        from public.research_surveys s where s.project_id = p.id), '[]'::jsonb)
  )
  from public.research_projects p where p.id = p_project_id;
$$;

-- ------------------------------------------------------- row level security

alter table public.business_clients enable row level security;
alter table public.client_access enable row level security;
alter table public.research_projects enable row level security;
alter table public.research_surveys enable row level security;
alter table public.research_questions enable row level security;
alter table public.research_responses enable row level security;
alter table public.research_answers enable row level security;
alter table public.research_reports enable row level security;

revoke all on public.business_clients, public.client_access, public.research_projects, public.research_surveys,
              public.research_questions, public.research_responses, public.research_answers, public.research_reports
  from anon, authenticated;

grant select, insert, update, delete on public.business_clients, public.research_projects to authenticated;
grant select, delete on public.client_access, public.research_surveys to authenticated;
grant select on public.research_questions, public.research_responses, public.research_answers, public.research_reports to authenticated;
-- The snapshot is never editable; only the written parts of a report are.
grant update (title, analyst_notes, conclusion) on public.research_reports to authenticated;

drop policy if exists "Admins manage clients" on public.business_clients;
create policy "Admins manage clients" on public.business_clients for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage client access" on public.client_access;
create policy "Admins manage client access" on public.client_access for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage projects" on public.research_projects;
create policy "Admins manage projects" on public.research_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins manage surveys" on public.research_surveys;
create policy "Admins manage surveys" on public.research_surveys for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "Admins read questions" on public.research_questions;
create policy "Admins read questions" on public.research_questions for select to authenticated using (public.is_admin());
drop policy if exists "Admins read responses" on public.research_responses;
create policy "Admins read responses" on public.research_responses for select to authenticated using (public.is_admin());
drop policy if exists "Admins read answers" on public.research_answers;
create policy "Admins read answers" on public.research_answers for select to authenticated using (public.is_admin());
drop policy if exists "Admins manage reports" on public.research_reports;
create policy "Admins manage reports" on public.research_reports for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------- admin: survey builder

-- Creates or updates a survey and its questions in one transaction.
-- Once a survey has responses only its title, intro and sponsor label change.
create or replace function public.admin_save_survey(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_project uuid := nullif(p ->> 'project_id', '')::uuid;
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_intro text := btrim(coalesce(p ->> 'intro', ''));
  v_sponsor text := btrim(coalesce(p ->> 'sponsor_label', ''));
  v_questions jsonb := coalesce(p -> 'questions', '[]'::jsonb);
  v_locked boolean := false;
  v_slug text;
  q jsonb;
  v_pos int := 0;
  v_kind text;
  v_options jsonb;
  v_count int;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if v_project is null or not exists (select 1 from public.research_projects r where r.id = v_project) then
    raise exception 'PROJECT_NOT_FOUND';
  end if;
  if char_length(v_title) not between 3 and 160 then raise exception 'INVALID_TITLE'; end if;
  if char_length(v_sponsor) not between 2 and 80 then raise exception 'INVALID_SPONSOR'; end if;
  if char_length(v_intro) > 1000 then raise exception 'INVALID_INTRO'; end if;

  if v_id is null then
    insert into public.research_surveys (project_id, title, intro, sponsor_label, slug)
    values (v_project, v_title, v_intro, v_sponsor, private.slugify(v_title))
    returning id, slug into v_id, v_slug;
  else
    update public.research_surveys set title = v_title, intro = v_intro, sponsor_label = v_sponsor
     where id = v_id and project_id = v_project returning slug into v_slug;
    if not found then raise exception 'SURVEY_NOT_FOUND'; end if;
    v_locked := exists (select 1 from public.research_responses r where r.survey_id = v_id);
  end if;

  if not v_locked then
    if jsonb_typeof(v_questions) <> 'array' or jsonb_array_length(v_questions) not between 1 and 20 then
      raise exception 'INVALID_QUESTIONS';
    end if;
    if (select count(*) from jsonb_array_elements(v_questions) e where coalesce((e ->> 'is_segment')::boolean, false)) > 1 then
      raise exception 'ONE_SEGMENT_ONLY';
    end if;
    delete from public.research_questions where survey_id = v_id;
    for q in select * from jsonb_array_elements(v_questions) loop
      v_kind := q ->> 'kind';
      if v_kind not in ('yes_no', 'single_choice', 'multi_choice', 'rating', 'preference') then
        raise exception 'INVALID_QUESTION_KIND';
      end if;
      if char_length(btrim(coalesce(q ->> 'prompt', ''))) not between 3 and 300 then
        raise exception 'INVALID_PROMPT';
      end if;
      if v_kind = 'yes_no' then
        v_options := '[{"id":"yes","text":"Yes"},{"id":"no","text":"No"}]'::jsonb;
      elsif v_kind = 'rating' then
        v_options := '[]'::jsonb;
      else
        if jsonb_typeof(q -> 'options') <> 'array' then raise exception 'INVALID_OPTIONS'; end if;
        v_count := jsonb_array_length(q -> 'options');
        if v_count < 2 or v_count > (case when v_kind = 'preference' then 6 else 10 end)
           or exists (select 1 from jsonb_array_elements(q -> 'options') o where char_length(btrim(coalesce(o ->> 'text', ''))) not between 1 and 120)
           or (select count(distinct lower(btrim(o ->> 'text'))) from jsonb_array_elements(q -> 'options') o) <> v_count then
          raise exception 'INVALID_OPTIONS';
        end if;
        -- Keep existing option ids (8 hex characters); give new options a fresh one.
        select jsonb_agg(jsonb_build_object(
                 'id', case when (o.val ->> 'id') ~ '^[0-9a-f]{8}$' then o.val ->> 'id' else substr(md5(random()::text || o.ord), 1, 8) end,
                 'text', btrim(o.val ->> 'text')) order by o.ord)
          into v_options
          from jsonb_array_elements(q -> 'options') with ordinality o(val, ord);
      end if;
      insert into public.research_questions (survey_id, position, kind, prompt, options, rating_max, required, is_segment)
      values (v_id, v_pos, v_kind, btrim(q ->> 'prompt'), v_options,
              case when v_kind = 'rating' then coalesce(nullif(q ->> 'rating_max', '')::int, 5) end,
              coalesce((q ->> 'required')::boolean, true),
              coalesce((q ->> 'is_segment')::boolean, false));
      v_pos := v_pos + 1;
    end loop;
  end if;

  return jsonb_build_object('id', v_id, 'slug', v_slug, 'questions_locked', v_locked);
end;
$$;

-- Gives a signed-in account read access to one client's projects in the client portal.
create or replace function public.admin_grant_client_access(p_client_id uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then
    raise exception 'ACCOUNT_NOT_FOUND';
  end if;
  insert into public.client_access (client_id, user_id, granted_by) values (p_client_id, v_user, auth.uid())
  on conflict (client_id, user_id) do nothing;
end;
$$;

create or replace function public.admin_client_access(p_client_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'email', u.email, 'created_at', a.created_at) order by a.created_at)
      from public.client_access a join auth.users u on u.id = a.user_id where a.client_id = p_client_id), '[]'::jsonb);
end;
$$;

create or replace function public.admin_project_results(p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.research_projects where id = p_project_id) then
    raise exception 'PROJECT_NOT_FOUND';
  end if;
  return private.project_results(p_project_id);
end;
$$;

-- Anonymised answers for CSV export: no account ids, no network data.
create or replace function public.admin_export_responses(p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'response', left(md5(r.id::text), 10), 'submitted_at', r.created_at, 'survey', s.title,
             'question', q.prompt, 'kind', q.kind,
             'answer', (select o ->> 'text' from jsonb_array_elements(q.options) o where o ->> 'id' = a.option_id),
             'rating', a.rating, 'rank', a.rank)
           order by r.created_at, r.id, q.position, a.rank nulls first, a.id)
      from public.research_responses r
      join public.research_surveys s on s.id = r.survey_id
      join public.research_answers a on a.response_id = r.id
      join public.research_questions q on q.id = a.question_id
     where r.project_id = p_project_id), '[]'::jsonb);
end;
$$;

-- --------------------------------------------------------- admin: reports

create or replace function public.admin_generate_report(p_project_id uuid, p_title text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_project public.research_projects;
  v_snapshot jsonb;
  v_version int;
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_project from public.research_projects where id = p_project_id for update;
  if not found then
    raise exception 'PROJECT_NOT_FOUND';
  end if;
  if v_project.status not in ('completed', 'report_generated') then
    raise exception 'PROJECT_NOT_COMPLETED';
  end if;
  if not exists (select 1 from public.research_responses r where r.project_id = p_project_id) then
    raise exception 'NO_RESPONSES';
  end if;
  v_snapshot := private.project_results(p_project_id) || jsonb_build_object('generated_at', now());
  select coalesce(max(version), 0) + 1 into v_version from public.research_reports where project_id = p_project_id;
  insert into public.research_reports (project_id, version, title, snapshot, generated_by)
  values (p_project_id, v_version, coalesce(nullif(btrim(p_title), ''), v_project.title || ': research report'), v_snapshot, auth.uid())
  returning id into v_id;
  update public.research_projects set status = 'report_generated' where id = p_project_id;
  return jsonb_build_object('id', v_id, 'version', v_version);
end;
$$;

-- Stores the AI summary written by the research-summary Edge Function.
create or replace function public.admin_set_report_ai_summary(p_report_id uuid, p_summary text, p_model text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.research_reports
     set ai_summary = nullif(left(btrim(coalesce(p_summary, '')), 8000), ''), ai_model = left(p_model, 80),
         ai_generated_at = case when nullif(btrim(coalesce(p_summary, '')), '') is null then null else now() end
   where id = p_report_id;
  if not found then
    raise exception 'REPORT_NOT_FOUND';
  end if;
end;
$$;

-- Creates (or replaces) an unguessable read-only link to one report.
create or replace function public.admin_share_report(p_report_id uuid, p_days int default 30)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires timestamptz := now() + make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.research_reports set share_token = v_token, share_expires_at = v_expires where id = p_report_id;
  if not found then
    raise exception 'REPORT_NOT_FOUND';
  end if;
  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

create or replace function public.admin_revoke_report_share(p_report_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  update public.research_reports set share_token = null, share_expires_at = null where id = p_report_id;
end;
$$;

create or replace function private.report_json(r public.research_reports)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'project_id', r.project_id, 'version', r.version, 'title', r.title,
           'snapshot', r.snapshot, 'analyst_notes', r.analyst_notes, 'conclusion', r.conclusion,
           'ai_summary', r.ai_summary, 'ai_model', r.ai_model, 'ai_generated_at', r.ai_generated_at,
           'generated_at', r.generated_at);
$$;

-- --------------------------------------------------------------- public

-- A sponsored survey by its link. Never returns results or client details
-- beyond the sponsor label.
create or replace function public.get_research_survey(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', s.id, 'slug', s.slug, 'title', s.title, 'intro', s.intro, 'sponsor_label', s.sponsor_label,
    'accepting', private.project_accepting(p),
    'ends_at', p.end_at,
    'already_responded', exists (select 1 from public.research_responses r where r.survey_id = s.id and r.respondent_id = auth.uid()),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'prompt', q.prompt, 'options', q.options,
                                          'rating_max', q.rating_max, 'required', q.required) order by q.position, q.id)
        from public.research_questions q where q.survey_id = s.id), '[]'::jsonb))
  from public.research_surveys s join public.research_projects p on p.id = s.project_id
  where s.slug = p_slug and p.status in ('active', 'paused', 'completed', 'report_generated');
$$;

-- The only way a survey response is written. Every answer is checked here.
-- p_answers: [{ "question_id": "...", "option_id": "...", "option_ids": [...], "rating": 4, "ranking": [...] }]
create or replace function public.submit_research_response(p_slug text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_hash text := private.ip_hash();
  v_survey public.research_surveys;
  v_project public.research_projects;
  v_response uuid;
  q public.research_questions;
  a jsonb;
  v_ids text[];
  v_valid text[];
  v_rating int;
  v_limit int;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;
  select * into v_survey from public.research_surveys where slug = p_slug;
  if not found then
    raise exception 'SURVEY_NOT_FOUND';
  end if;
  select * into v_project from public.research_projects where id = v_survey.project_id;
  if not private.project_accepting(v_project) then
    raise exception 'SURVEY_CLOSED';
  end if;
  if exists (select 1 from public.research_responses r where r.survey_id = v_survey.id and r.respondent_id = v_uid) then
    raise exception 'ALREADY_RESPONDED';
  end if;
  if v_hash is not null then
    select votes_per_poll_per_ip_per_day into v_limit from public.app_settings;
    if (select count(*) from public.research_responses r
         where r.ip_hash = v_hash and r.survey_id = v_survey.id and r.created_at > now() - interval '1 day') >= v_limit then
      raise exception 'RATE_LIMITED';
    end if;
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) > 20
     or exists (select 1 from jsonb_array_elements(p_answers) e
                 where not exists (select 1 from public.research_questions x
                                    where x.survey_id = v_survey.id and x.id::text = e ->> 'question_id'))
     or (select count(distinct e ->> 'question_id') from jsonb_array_elements(p_answers) e) <> jsonb_array_length(p_answers) then
    raise exception 'INVALID_ANSWERS';
  end if;

  insert into public.research_responses (survey_id, project_id, respondent_id, ip_hash)
  values (v_survey.id, v_project.id, v_uid, v_hash)
  returning id into v_response;

  for q in select * from public.research_questions where survey_id = v_survey.id order by position loop
    select e into a from jsonb_array_elements(p_answers) e where e ->> 'question_id' = q.id::text;
    select array_agg(o ->> 'id') into v_valid from jsonb_array_elements(q.options) o;

    if a is null then
      if q.required then raise exception 'ANSWER_REQUIRED'; end if;
      continue;
    end if;

    if q.kind in ('yes_no', 'single_choice') then
      if not coalesce(a ->> 'option_id' = any (v_valid), false) then raise exception 'INVALID_ANSWERS'; end if;
      insert into public.research_answers (response_id, question_id, option_id) values (v_response, q.id, a ->> 'option_id');
    elsif q.kind = 'multi_choice' then
      if jsonb_typeof(a -> 'option_ids') <> 'array' then raise exception 'INVALID_ANSWERS'; end if;
      select array_agg(distinct x) into v_ids from jsonb_array_elements_text(a -> 'option_ids') x;
      if v_ids is null or not (v_ids <@ v_valid) or cardinality(v_ids) <> jsonb_array_length(a -> 'option_ids') then
        raise exception 'INVALID_ANSWERS';
      end if;
      insert into public.research_answers (response_id, question_id, option_id) select v_response, q.id, unnest(v_ids);
    elsif q.kind = 'rating' then
      if jsonb_typeof(a -> 'rating') <> 'number' then raise exception 'INVALID_ANSWERS'; end if;
      v_rating := (a ->> 'rating')::numeric::int;
      if (a ->> 'rating')::numeric <> v_rating or v_rating not between 1 and q.rating_max then
        raise exception 'INVALID_ANSWERS';
      end if;
      insert into public.research_answers (response_id, question_id, rating) values (v_response, q.id, v_rating);
    else -- preference: a full ranking of every option
      if jsonb_typeof(a -> 'ranking') <> 'array' then raise exception 'INVALID_ANSWERS'; end if;
      select array_agg(distinct x) into v_ids from jsonb_array_elements_text(a -> 'ranking') x;
      if v_ids is null or cardinality(v_ids) <> cardinality(v_valid) or jsonb_array_length(a -> 'ranking') <> cardinality(v_valid)
         or not (v_ids <@ v_valid) then
        raise exception 'INVALID_ANSWERS';
      end if;
      insert into public.research_answers (response_id, question_id, option_id, rank)
      select v_response, q.id, x.val, x.ord from jsonb_array_elements_text(a -> 'ranking') with ordinality x(val, ord);
    end if;
  end loop;

  return jsonb_build_object('ok', true);
end;
$$;

-- A shared report, by its unguessable link, until it expires or is revoked.
create or replace function public.get_shared_report(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.report_json(r) from public.research_reports r
   where length(p_token) = 64 and r.share_token = p_token and r.share_expires_at > now();
$$;

-- ------------------------------------------------------------ client portal

create or replace function public.client_my_projects()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'title', p.title, 'status', p.status, 'start_at', p.start_at, 'end_at', p.end_at,
           'response_target', p.response_target, 'accepting', private.project_accepting(p),
           'client', c.name,
           'responses', (select count(*) from public.research_responses r where r.project_id = p.id),
           'reports', coalesce((select jsonb_agg(jsonb_build_object('id', rr.id, 'version', rr.version, 'title', rr.title,
                                                                    'generated_at', rr.generated_at) order by rr.version desc)
                                  from public.research_reports rr where rr.project_id = p.id), '[]'::jsonb))
         order by p.created_at desc), '[]'::jsonb)
    from public.research_projects p
    join public.business_clients c on c.id = p.client_id
   where p.status <> 'draft' and private.has_client_access(p.client_id);
$$;

create or replace function public.client_project_results(p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_client uuid;
begin
  select client_id into v_client from public.research_projects where id = p_project_id and status <> 'draft';
  if v_client is null or not private.has_client_access(v_client) then
    raise exception 'FORBIDDEN';
  end if;
  return private.project_results(p_project_id);
end;
$$;

create or replace function public.client_get_report(p_report_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_report public.research_reports;
begin
  select r.* into v_report from public.research_reports r join public.research_projects p on p.id = r.project_id
   where r.id = p_report_id and private.has_client_access(p.client_id);
  if not found then
    raise exception 'FORBIDDEN';
  end if;
  return private.report_json(v_report);
end;
$$;

-- Lets the app know whether to show the client portal link to this account.
create or replace function public.my_client_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('client_id', c.id, 'name', c.name) order by c.name), '[]'::jsonb)
    from public.client_access a join public.business_clients c on c.id = a.client_id
   where a.user_id = auth.uid();
$$;

-- Closes projects whose end date has passed. Run by the scheduler.
create or replace function public.complete_ended_projects()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  update public.research_projects set status = 'completed'
   where status in ('active', 'paused') and end_at is not null and end_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ----------------------------------------------------------------- grants

revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.get_feed(text, text, text, int, int, uuid) to anon, authenticated;
grant execute on function public.get_poll(text) to anon, authenticated;
grant execute on function public.get_highlights() to anon, authenticated;
grant execute on function public.track_share(uuid, text) to anon, authenticated;
grant execute on function public.track_view(uuid) to anon, authenticated;
grant execute on function public.track_events(uuid, uuid, jsonb, jsonb) to anon, authenticated;
grant execute on function public.get_research_survey(text) to anon, authenticated;
grant execute on function public.get_shared_report(text) to anon, authenticated;
grant execute on function public.get_my_votes() to authenticated;
grant execute on function public.cast_vote(uuid, uuid, boolean) to authenticated;
grant execute on function public.submit_research_response(text, jsonb) to authenticated;
grant execute on function public.client_my_projects() to authenticated;
grant execute on function public.client_project_results(uuid) to authenticated;
grant execute on function public.client_get_report(uuid) to authenticated;
grant execute on function public.my_client_access() to authenticated;
grant execute on function public.admin_save_poll(jsonb) to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
grant execute on function public.admin_reset_votes(uuid) to authenticated;
grant execute on function public.admin_overview() to authenticated;
grant execute on function public.admin_poll_analytics(uuid) to authenticated;
grant execute on function public.admin_platform_overview(timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_live_polls() to authenticated;
grant execute on function public.admin_live_poll(uuid, int, timestamptz) to authenticated;
grant execute on function public.admin_behaviour(timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_event_report(text, timestamptz, timestamptz) to authenticated;
grant execute on function public.admin_trending(text, text) to authenticated;
grant execute on function public.admin_vote_alerts(int) to authenticated;
grant execute on function public.admin_save_survey(jsonb) to authenticated;
grant execute on function public.admin_grant_client_access(uuid, text) to authenticated;
grant execute on function public.admin_client_access(uuid) to authenticated;
grant execute on function public.admin_project_results(uuid) to authenticated;
grant execute on function public.admin_export_responses(uuid) to authenticated;
grant execute on function public.admin_generate_report(uuid, text) to authenticated;
grant execute on function public.admin_set_report_ai_summary(uuid, text, text) to authenticated;
grant execute on function public.admin_share_report(uuid, int) to authenticated;
grant execute on function public.admin_revoke_report_share(uuid) to authenticated;
