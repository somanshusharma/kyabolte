-- Publishes scheduled polls every minute, inside the database. It does not
-- depend on anyone's phone or browser being open.
--
-- Even if this job is late or disabled, a scheduled poll still becomes visible
-- at its time, because the read rules treat "scheduled and due" as published.
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'publish-due-polls';
select cron.schedule('publish-due-polls', '* * * * *', $$select public.publish_due_polls()$$);
