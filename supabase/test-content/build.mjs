// Turns content.mjs into test-content.sql.   node supabase/test-content/build.mjs
// Run the SQL in a development project only. Running it again puts the set
// back to its original state; content that is not in the set is not touched.
import { readFileSync, writeFileSync } from 'node:fs';
import { polls, predictions } from './content.mjs';

const here = (f) => new URL(f, import.meta.url);
const captions = JSON.parse(readFileSync(here('captions.json'), 'utf8'));

// Groups take turns, so no two neighbours in the feed are of the same kind.
const groups = Object.values(polls);
const order = [];
for (let i = 0; groups.some((g) => g[i]); i++) for (const g of groups) if (g[i]) order.push(g[i]);

const media = (name, ext) => `/test-media/${name}.${ext}`;
const rows = order.map((p) => ({
  ...p,
  say: undefined,
  ...(p.say && { aud: media(`voice/${p.k}`, 'm4a'), cap: captions[p.k] }),
  ...(p.vid && { vid: media(p.vid, 'mp4'), img: media(`${p.vid}-poster`, 'jpg') }),
  ...(p.img && { img: media(p.img, 'jpg') }),
  o: p.o.map((x) => (Array.isArray(x) ? { t: x[0], i: media(`${x[1]}-square`, 'jpg') } : { t: x })),
}));
const preds = predictions.map((p) => ({ ...p, ...(p.img && { img: media(p.img, 'jpg') }) }));

const missing = rows.filter((r) => r.aud && !r.cap).map((r) => r.k);
if (missing.length) throw new Error(`No captions for: ${missing.join(', ')}.`);
const json = (x) => {
  const s = JSON.stringify(x);
  if (s.includes('$test$')) throw new Error('Text cannot contain $test$.');
  return `$test$${s}$test$`;
};

writeFileSync(
  here('test-content.sql'),
  `-- TEST CONTENT for development. Built from content.mjs by build.mjs: do not edit by hand.
-- Everything here has is_test = true. Remove it in Admin > Poll Manager > Test content.

do $do$
declare
  r jsonb;
  n bigint;
  v_id uuid;
  v_pr public.predictions;
begin
  delete from public.polls where is_test and slug in (select 'test-' || (x ->> 'k') from jsonb_array_elements(${json(rows.map((r) => ({ k: r.k })))}::jsonb) x);
  delete from public.predictions where is_test and slug in (select 'test-' || (x ->> 'k') from jsonb_array_elements(${json(preds.map((r) => ({ k: r.k })))}::jsonb) x);

  for r, n in select value, ordinality from jsonb_array_elements(
${json(rows)}::jsonb) with ordinality loop
    insert into public.polls (slug, question, category_id, status, published_at, closes_at, is_test, feed_position, is_sponsored, sponsor_name, sponsor_note,
                              allow_vote_change, image_url, video_url, audio_url, audio_captions, content_blocks, layout, poll_format)
    select 'test-' || (r ->> 'k'), r ->> 'q', c.id, 'published', now() - interval '2 days' - n * interval '1 minute',
           case when (r ->> 'closed')::boolean then now() - interval '1 hour' when r ? 'closesIn' then now() + (r ->> 'closesIn')::int * interval '1 day' end,
           true, n, r ? 'sponsor', r ->> 'sponsor', case when r ? 'sponsor' then 'Test sponsor, not a real brand.' end,
           coalesce((r ->> 'change')::boolean, false), r ->> 'img', r ->> 'vid', r ->> 'aud', coalesce(r -> 'cap', '[]'::jsonb),
           private.clean_blocks(coalesce(r -> 'b', '[]'::jsonb)), coalesce(r ->> 'l', 'auto'), coalesce(r ->> 'f', 'choice')
      from public.categories c where c.slug = r ->> 'c'
    returning id into strict v_id;
    insert into public.poll_options (poll_id, option_text, display_order, image_url)
    select v_id, o ->> 't', i - 1, o ->> 'i' from jsonb_array_elements(r -> 'o') with ordinality x(o, i);
    -- Without a row the second side keeps its default blocks.
    if r ? 'r' or r ? 's' then
      insert into public.poll_reveals (poll_id, blocks, simulated_counts)
      values (v_id, private.clean_reveal_blocks(coalesce(r -> 'r', '[{"type":"community"},{"type":"ai_insight"}]'::jsonb)), r -> 's');
    end if;
  end loop;

  for r, n in select value, ordinality from jsonb_array_elements(
${json(preds)}::jsonb) with ordinality loop
    insert into public.predictions (slug, question, details, category_id, closes_at, points, status, format, config, content_blocks, image_url, is_test, feed_position)
    select 'test-' || (r ->> 'k'), r ->> 'q', 'Test prediction, to try this format.', c.id, now() + (r ->> 'd')::int * interval '1 day', (r ->> 'pts')::int, 'open', r ->> 'f',
           private.clean_prediction_config(r ->> 'f', coalesce(r -> 'cfg', '{}'::jsonb)), private.clean_blocks(coalesce(r -> 'b', '[]'::jsonb)), r ->> 'img', true, n
      from public.categories c where c.slug = r ->> 'c'
    returning * into strict v_pr;
    insert into public.prediction_options (prediction_id, option_text, display_order)
    select v_pr.id, o, i - 1 from jsonb_array_elements_text(r -> 'o') with ordinality x(o, i);
    if r ? 'result' then
      update public.predictions set status = 'resolved', resolved_at = now(), resolution_note = 'Test result. Not a real outcome.',
             resolved_option_id = (select o.id from public.prediction_options o where o.prediction_id = v_pr.id and o.display_order = (r ->> 'result')::int)
       where id = v_pr.id;
    end if;
  end loop;
end
$do$;
`,
);
console.log(`${rows.length} polls and ${preds.length} predictions written to test-content.sql`);
