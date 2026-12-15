-- Scheduled analytics jobs (pg_cron, inside the database).
--   * Every 10 minutes: recompute today's and yesterday's daily rollup.
--   * Daily at 03:30 IST: delete raw behaviour events older than 13 months.
--     Daily rollups, sessions and votes are kept.
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname in ('refresh-daily-analytics', 'purge-old-events');
select cron.schedule('refresh-daily-analytics', '*/10 * * * *', $$select public.refresh_recent_analytics()$$);
select cron.schedule('purge-old-events', '0 22 * * *', $$delete from public.user_events where occurred_at < now() - interval '13 months'$$);

-- Every 15 minutes: research projects past their end date stop collecting and are marked completed.
select cron.unschedule(jobid) from cron.job where jobname = 'complete-ended-projects';
select cron.schedule('complete-ended-projects', '*/15 * * * *', $$select public.complete_ended_projects()$$);
