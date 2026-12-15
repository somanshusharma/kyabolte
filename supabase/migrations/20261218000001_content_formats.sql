-- KyaBolte: flexible slide content and poll formats.
--   * polls.content_blocks: an ordered list of optional blocks shown under the
--     question (context, read more, image, gallery, sources, note). An empty
--     list means the poll keeps using its context text, exactly as before.
--   * polls.layout: how the slide is drawn. 'auto' picks from the poll's media.
--   * polls.poll_format: choice (default), yes_no or image_choice, with an
--     optional image per option.
-- All additive: existing polls keep working with the defaults.

alter table public.polls
  add column if not exists content_blocks jsonb not null default '[]'::jsonb,
  add column if not exists layout text not null default 'auto',
  add column if not exists poll_format text not null default 'choice';

alter table public.polls drop constraint if exists polls_layout_check;
alter table public.polls add constraint polls_layout_check check (layout in ('auto', 'photo', 'full', 'poster', 'audio'));
alter table public.polls drop constraint if exists polls_poll_format_check;
alter table public.polls add constraint polls_poll_format_check check (poll_format in ('choice', 'yes_no', 'image_choice'));
alter table public.polls drop constraint if exists polls_content_blocks_check;
alter table public.polls add constraint polls_content_blocks_check
  check (jsonb_typeof(content_blocks) = 'array' and pg_column_size(content_blocks) <= 40000);

alter table public.poll_options add column if not exists image_url text;
alter table public.poll_options drop constraint if exists poll_options_image_url_check;
alter table public.poll_options add constraint poll_options_image_url_check
  check (image_url is null or image_url ~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])');

-- https only, except a local Supabase used during development.
create or replace function private.media_url_ok(p_url text)
returns boolean language sql immutable set search_path = '' as $$
  select p_url is not null and p_url ~ '^(https://|http://(localhost|127\.0\.0\.1)[:/])' and char_length(p_url) <= 1000;
$$;

create or replace function private.clean_text(p jsonb, p_key text, p_min int, p_max int)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v text := btrim(coalesce(p ->> p_key, ''));
begin
  if p_min = 0 and v = '' then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) is distinct from 'string' or char_length(v) not between greatest(p_min, 1) and p_max then
    raise exception 'INVALID_BLOCKS';
  end if;
  return v;
end;
$$;

-- Validates and normalises an ordered list of content blocks. Unknown block
-- types, links that are not https and oversized text are refused.
--   context   { text }                      up to 400 characters
--   read_more { title?, text }              opens in place, up to 2,000 characters
--   image     { url, alt?, caption? }
--   gallery   { images: [{ url, alt? }] }   2 to 6 images
--   sources   { items: [{ label, url }] }   1 to 5 links
--   note      { text, tone: info|warning }
-- Every block also has { id, type, enabled }.
create or replace function private.clean_blocks(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  b jsonb;
  n bigint;
  t text;
  v_out jsonb := '[]'::jsonb;
  v_block jsonb;
  v_items jsonb;
  x jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then
    return '[]'::jsonb;
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 12 then
    raise exception 'INVALID_BLOCKS';
  end if;
  for b, n in select e.value, e.ordinality from jsonb_array_elements(p) with ordinality e loop
    if jsonb_typeof(b) <> 'object' then
      raise exception 'INVALID_BLOCKS';
    end if;
    t := b ->> 'type';
    v_block := jsonb_build_object(
      'id', left(coalesce(nullif(btrim(coalesce(b ->> 'id', '')), ''), 'b' || n), 40),
      'type', t,
      'enabled', case when jsonb_typeof(b -> 'enabled') = 'boolean' then (b -> 'enabled')::boolean else true end);

    if t = 'context' then
      v_block := v_block || jsonb_build_object('text', private.clean_text(b, 'text', 1, 400));
    elsif t = 'read_more' then
      v_block := v_block || jsonb_build_object('title', coalesce(private.clean_text(b, 'title', 0, 60), 'Read more'),
                                               'text', private.clean_text(b, 'text', 1, 2000));
    elsif t = 'image' then
      if not private.media_url_ok(b ->> 'url') then
        raise exception 'INVALID_BLOCKS';
      end if;
      v_block := v_block || jsonb_build_object('url', b ->> 'url', 'alt', private.clean_text(b, 'alt', 0, 200),
                                               'caption', private.clean_text(b, 'caption', 0, 200));
    elsif t = 'gallery' then
      if jsonb_typeof(b -> 'images') <> 'array' or jsonb_array_length(b -> 'images') not between 2 and 6 then
        raise exception 'INVALID_BLOCKS';
      end if;
      v_items := '[]'::jsonb;
      for x in select value from jsonb_array_elements(b -> 'images') loop
        if jsonb_typeof(x) <> 'object' or not private.media_url_ok(x ->> 'url') then
          raise exception 'INVALID_BLOCKS';
        end if;
        v_items := v_items || jsonb_build_array(jsonb_build_object('url', x ->> 'url', 'alt', private.clean_text(x, 'alt', 0, 200)));
      end loop;
      v_block := v_block || jsonb_build_object('images', v_items);
    elsif t = 'sources' then
      if jsonb_typeof(b -> 'items') <> 'array' or jsonb_array_length(b -> 'items') not between 1 and 5 then
        raise exception 'INVALID_BLOCKS';
      end if;
      v_items := '[]'::jsonb;
      for x in select value from jsonb_array_elements(b -> 'items') loop
        if jsonb_typeof(x) <> 'object' or coalesce(x ->> 'url', '') !~ '^https://' or char_length(x ->> 'url') > 1000 then
          raise exception 'INVALID_BLOCKS';
        end if;
        v_items := v_items || jsonb_build_array(jsonb_build_object('label', private.clean_text(x, 'label', 1, 80), 'url', x ->> 'url'));
      end loop;
      v_block := v_block || jsonb_build_object('items', v_items);
    elsif t = 'note' then
      if coalesce(b ->> 'tone', 'info') not in ('info', 'warning') then
        raise exception 'INVALID_BLOCKS';
      end if;
      v_block := v_block || jsonb_build_object('text', private.clean_text(b, 'text', 1, 300), 'tone', coalesce(b ->> 'tone', 'info'));
    else
      raise exception 'INVALID_BLOCKS';
    end if;
    v_out := v_out || jsonb_build_array(v_block);
  end loop;
  return v_out;
end;
$$;

-- Content blocks, layout, format and option images for one poll. The poll and
-- its options are saved first with admin_save_poll; option images are given in
-- option order. Once people have voted, option images can no longer change.
-- p: { content_blocks: [...], layout, poll_format, option_images: [url | null, ...] }
create or replace function public.admin_save_poll_content(p_poll_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_blocks jsonb;
  v_layout text := coalesce(nullif(p ->> 'layout', ''), 'auto');
  v_format text := coalesce(nullif(p ->> 'poll_format', ''), 'choice');
  v_images jsonb := coalesce(p -> 'option_images', '[]'::jsonb);
  v_option_count int;
  v_has_votes boolean;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if not exists (select 1 from public.polls where id = p_poll_id) then
    raise exception 'POLL_NOT_FOUND';
  end if;
  v_blocks := private.clean_blocks(p -> 'content_blocks');
  if v_layout not in ('auto', 'photo', 'full', 'poster', 'audio') then
    raise exception 'INVALID_LAYOUT';
  end if;
  if v_format not in ('choice', 'yes_no', 'image_choice') then
    raise exception 'INVALID_FORMAT';
  end if;
  select count(*) into v_option_count from public.poll_options where poll_id = p_poll_id;
  if jsonb_typeof(v_images) <> 'array' or jsonb_array_length(v_images) > v_option_count
     or exists (select 1 from jsonb_array_elements(v_images) e
                 where jsonb_typeof(e) <> 'null' and not (jsonb_typeof(e) = 'string' and (e #>> '{}' = '' or private.media_url_ok(e #>> '{}')))) then
    raise exception 'INVALID_MEDIA';
  end if;
  if v_format = 'yes_no' and v_option_count <> 2 then
    raise exception 'YES_NO_NEEDS_TWO_OPTIONS';
  end if;

  v_has_votes := exists (select 1 from public.votes where poll_id = p_poll_id);
  with wanted as (
    select o.id, nullif(v_images ->> (o.rn - 1)::int, '') as url, o.image_url as current
      from (select po.id, po.image_url, row_number() over (order by po.display_order, po.id) as rn
              from public.poll_options po where po.poll_id = p_poll_id) o
  )
  select v_has_votes and exists (select 1 from wanted where url is distinct from current) into v_has_votes;
  if v_has_votes then
    raise exception 'POLL_HAS_VOTES';
  end if;

  update public.poll_options o
     set image_url = nullif(v_images ->> (x.rn - 1)::int, '')
    from (select po.id, row_number() over (order by po.display_order, po.id) as rn
            from public.poll_options po where po.poll_id = p_poll_id) x
   where o.id = x.id;

  if v_format = 'image_choice' and exists (select 1 from public.poll_options where poll_id = p_poll_id and image_url is null) then
    raise exception 'IMAGE_CHOICE_NEEDS_IMAGES';
  end if;

  update public.polls set content_blocks = v_blocks, layout = v_layout, poll_format = v_format where id = p_poll_id;
end;
$$;

-- -------------------------------------------------------- poll JSON shape
-- Same as before, plus content_blocks, layout, poll_format and option images.

create or replace function private.poll_json(p public.polls, p_uid uuid)
returns jsonb language sql stable set search_path = '' as $$
  with state as (
    select (select v.option_id from public.votes v where v.poll_id = p.id and v.user_id = p_uid limit 1) as my_option_id,
           private.is_closed(p) as closed
  )
  select jsonb_build_object(
    'id', p.id,
    'slug', p.slug,
    'question', p.question,
    'category', (select jsonb_build_object('slug', c.slug, 'name', c.name) from public.categories c where c.id = p.category_id),
    'image_url', p.image_url,
    'video_url', p.video_url,
    'audio_url', p.audio_url,
    'audio_captions', p.audio_captions,
    'context_text', p.context_text,
    'content_blocks', p.content_blocks,
    'layout', p.layout,
    'poll_format', p.poll_format,
    'is_featured', p.is_featured,
    'is_sponsored', p.is_sponsored,
    'sponsor_name', p.sponsor_name,
    'sponsor_note', case when p.is_sponsored then p.sponsor_note end,
    'is_election', p.is_election,
    'allow_vote_change', p.allow_vote_change,
    'closes_at', p.closes_at,
    'published_at', coalesce(p.published_at, p.scheduled_at),
    'total_votes', p.total_votes,
    'like_count', p.like_count,
    'pov_count', p.pov_count,
    'liked', p_uid is not null and exists (select 1 from public.poll_likes l where l.poll_id = p.id and l.user_id = p_uid),
    'saved', p_uid is not null and exists (select 1 from public.poll_saves s where s.poll_id = p.id and s.user_id = p_uid),
    'my_pov', p_uid is not null and exists (select 1 from public.povs v where v.poll_id = p.id and v.user_id = p_uid),
    'closed', s.closed,
    'options', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text, 'image_url', o.image_url) order by o.display_order, o.id)
        from public.poll_options o where o.poll_id = p.id), '[]'::jsonb),
    'my_option_id', s.my_option_id,
    'counts', case when s.my_option_id is not null or s.closed then coalesce((
      select jsonb_object_agg(o.id, (select count(*) from public.votes v where v.option_id = o.id))
        from public.poll_options o where o.poll_id = p.id), '{}'::jsonb) end
  )
  from state s;
$$;

-- ------------------------------------------------------------------ grants

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.admin_save_poll_content(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_poll_content(uuid, jsonb) to authenticated;
