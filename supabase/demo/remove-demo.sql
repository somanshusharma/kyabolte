-- Removes every DEMO item created by the demo seed. Real content is never touched:
-- only rows whose question or title starts with exactly "DEMO: " are deleted.
-- Options, entries, votes, likes and saves on them go with them (cascade).
begin;
delete from public.polls where question like 'DEMO: %';
delete from public.predictions where question like 'DEMO: %';
delete from public.challenges where title like 'DEMO: %';
commit;
