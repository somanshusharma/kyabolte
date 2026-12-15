-- KyaBolte: missing foreign-key indexes, and an audit trail for admin actions.
--
-- The audit trail is written by triggers, so every path that changes these
-- rows is recorded (admin functions, the scheduler, the SQL editor) without
-- changing any existing function. auth.uid() is the signed-in admin when the
-- change comes from the app, and null for the scheduler or the SQL editor.
-- Safe to run more than once.

-- ------------------------------------------------------- foreign-key indexes

create index if not exists challenge_entries_user_idx on public.challenge_entries (user_id);
create index if not exists challenge_options_question_idx on public.challenge_options (question_id);
create index if not exists challenge_winners_user_idx on public.challenge_winners (user_id);
create index if not exists client_access_granted_by_idx on public.client_access (granted_by);
create index if not exists notification_reads_user_idx on public.notification_reads (user_id);
create index if not exists poll_analytics_option_idx on public.poll_analytics (option_id);
create index if not exists polls_created_by_idx on public.polls (created_by);
create index if not exists povs_poll_option_idx on public.povs (poll_id, option_id);
create index if not exists povs_user_idx on public.povs (user_id);
create index if not exists prediction_entries_option_idx on public.prediction_entries (prediction_id, option_id);
create index if not exists predictions_category_idx on public.predictions (category_id);
create index if not exists predictions_created_by_idx on public.predictions (created_by);
create index if not exists research_projects_created_by_idx on public.research_projects (created_by);
create index if not exists research_reports_generated_by_idx on public.research_reports (generated_by);
create index if not exists research_responses_respondent_idx on public.research_responses (respondent_id);
create index if not exists user_sessions_user_idx on public.user_sessions (user_id);
create index if not exists votes_poll_option_idx on public.votes (poll_id, option_id);

-- ------------------------------------------------------------- audit trail

alter table public.predictions add column if not exists resolved_by uuid references auth.users (id) on delete set null;
create index if not exists predictions_resolved_by_idx on public.predictions (resolved_by);

create table if not exists public.admin_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  -- No foreign key: the log keeps who acted even after that account is deleted.
  actor uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb
);
create index if not exists admin_audit_log_at_idx on public.admin_audit_log (at desc);
create index if not exists admin_audit_log_entity_idx on public.admin_audit_log (entity, entity_id);
create index if not exists admin_audit_log_actor_idx on public.admin_audit_log (actor);

alter table public.admin_audit_log enable row level security;
drop policy if exists "Admins read the audit log" on public.admin_audit_log;
create policy "Admins read the audit log" on public.admin_audit_log for select to authenticated using (public.is_admin());
-- Nobody writes to the log directly, and nobody can edit or delete it from the app.
revoke all on public.admin_audit_log from public, anon, authenticated;
grant select on public.admin_audit_log to authenticated;

create or replace function private.audit(p_action text, p_entity text, p_entity_id uuid, p_details jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (actor, action, entity, entity_id, details)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- Predictions: created, opened, resolved (who, which answer, note, source), cancelled, deleted.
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
      'note', new.resolution_note, 'source', new.resolution_source));
  elsif new.closes_at is distinct from old.closes_at then
    perform private.audit('prediction.deadline_changed', 'prediction', new.id, jsonb_build_object('from', old.closes_at, 'to', new.closes_at));
  end if;
  return new;
end;
$$;

-- Records who entered the result on the row itself, so it shows with the prediction.
create or replace function private.stamp_resolver()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('resolved', 'void') and new.status is distinct from old.status then
    new.resolved_by := auth.uid();
  end if;
  return new;
end;
$$;

drop trigger if exists predictions_stamp_resolver on public.predictions;
create trigger predictions_stamp_resolver before update on public.predictions
for each row execute function private.stamp_resolver();
drop trigger if exists predictions_audit on public.predictions;
create trigger predictions_audit after insert or update or delete on public.predictions
for each row execute function private.audit_predictions();

-- Challenges: status changes, prize confirmation, deletion.
create or replace function private.audit_challenges()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.audit('challenge.deleted', 'challenge', old.id, jsonb_build_object('title', old.title));
    return old;
  end if;
  if tg_op = 'INSERT' then
    perform private.audit('challenge.created', 'challenge', new.id, '{}'::jsonb);
    return new;
  end if;
  if new.status is distinct from old.status then
    perform private.audit('challenge.' || new.status, 'challenge', new.id, jsonb_build_object('title', new.title, 'from', old.status, 'winners_note', new.winners_note));
  end if;
  if new.prize_confirmed is distinct from old.prize_confirmed or new.prize_title is distinct from old.prize_title then
    perform private.audit('challenge.prize_changed', 'challenge', new.id, jsonb_build_object(
      'title', new.title, 'prize', new.prize_title, 'confirmed', new.prize_confirmed, 'was_confirmed', old.prize_confirmed));
  end if;
  return new;
end;
$$;
drop trigger if exists challenges_audit on public.challenges;
create trigger challenges_audit after insert or update or delete on public.challenges
for each row execute function private.audit_challenges();

-- Polls: status changes and deletion (content edits are frequent and not logged).
create or replace function private.audit_polls()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.audit('poll.deleted', 'poll', old.id, jsonb_build_object('question', old.question, 'total_votes', old.total_votes));
    return old;
  end if;
  if new.status is distinct from old.status then
    perform private.audit('poll.' || new.status, 'poll', new.id, jsonb_build_object('question', new.question, 'from', old.status));
  end if;
  return new;
end;
$$;
drop trigger if exists polls_audit on public.polls;
create trigger polls_audit after update or delete on public.polls
for each row execute function private.audit_polls();

-- Votes removed by an admin (a poll reset). A person deleting their own
-- account is not an admin action and is not logged.
create or replace function private.audit_vote_resets()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() then
    perform private.audit('poll.votes_reset', 'poll', d.poll_id, jsonb_build_object('votes_removed', d.n))
       from (select poll_id, count(*) as n from removed group by poll_id) d;
  end if;
  return null;
end;
$$;
drop trigger if exists votes_audit_reset on public.votes;
create trigger votes_audit_reset after delete on public.votes
referencing old table as removed for each statement execute function private.audit_vote_resets();

-- POV moderation.
create or replace function private.audit_povs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform private.audit('pov.' || new.status, 'pov', new.id, jsonb_build_object('poll_id', new.poll_id));
  end if;
  return new;
end;
$$;
drop trigger if exists povs_audit on public.povs;
create trigger povs_audit after update on public.povs
for each row execute function private.audit_povs();

-- Messages sent to everyone.
create or replace function private.audit_broadcasts()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then
    perform private.audit('notification.broadcast', 'notification', new.id, jsonb_build_object('kind', new.kind, 'title', new.title, 'link', new.link));
  end if;
  return new;
end;
$$;
drop trigger if exists notifications_audit on public.notifications;
create trigger notifications_audit after insert on public.notifications
for each row execute function private.audit_broadcasts();

-- Role changes (who became or stopped being an admin).
create or replace function private.audit_roles()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role is distinct from old.role then
    perform private.audit('user.role_changed', 'user', new.id, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_audit_role on public.profiles;
create trigger profiles_audit_role after update on public.profiles
for each row execute function private.audit_roles();

-- Settings that change voting limits or thresholds.
create or replace function private.audit_settings()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_changes jsonb;
begin
  select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}'::jsonb) into v_changes
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
   where n.value is distinct from o.value and n.key <> 'updated_at';
  if v_changes <> '{}'::jsonb then
    perform private.audit('settings.changed', 'settings', null, v_changes);
  end if;
  return new;
end;
$$;
drop trigger if exists app_settings_audit on public.app_settings;
create trigger app_settings_audit after update on public.app_settings
for each row execute function private.audit_settings();

revoke execute on all functions in schema private from public, anon, authenticated;
