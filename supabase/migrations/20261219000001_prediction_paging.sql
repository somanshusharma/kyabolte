-- Prediction lists: sort before cutting off, and page through long lists.
-- The old version took any 100 rows and sorted those, so with more than 100
-- open predictions some never appeared. Calls that pass only p_filter still work.
drop function if exists public.get_predictions(text);
create or replace function public.get_predictions(p_filter text default 'open', p_limit int default 100, p_offset int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.prediction_json(x.pr, auth.uid()) order by x.o1, x.o2 desc, (x.pr).id), '[]'::jsonb)
    from (
      select s.pr, s.o1, s.o2
        from (
          select pr,
                 case when p_filter in ('open', 'locked') then extract(epoch from pr.closes_at) else 0 end as o1,
                 case when p_filter in ('open', 'locked') then 0 else extract(epoch from coalesce(pr.resolved_at, pr.closes_at)) end as o2
            from public.predictions pr
           where case p_filter
                   when 'open' then pr.status = 'open' and pr.closes_at > now()
                   when 'locked' then pr.status = 'open' and pr.closes_at <= now()
                   when 'resolved' then pr.status in ('resolved', 'void')
                   when 'mine' then pr.status <> 'draft' and exists (
                     select 1 from public.prediction_entries e where e.prediction_id = pr.id and e.user_id = auth.uid())
                   else false
                 end
        ) s
       order by s.o1, s.o2 desc, (s.pr).id
       limit least(greatest(coalesce(p_limit, 100), 1), 100)
      offset greatest(coalesce(p_offset, 0), 0)
    ) x;
$$;
revoke all on function public.get_predictions(text, int, int) from public;
grant execute on function public.get_predictions(text, int, int) to anon, authenticated;
