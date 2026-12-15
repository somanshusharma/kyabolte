// pov-summary: writes the AI summary of why people voted the way they did on one poll.
//
// Grounding and privacy rules:
//   * The model sees only the poll wording, the vote counts and the visible POV
//     texts (no names, ids, times or network data).
//   * It is told to summarise only what the POVs say, never to quote or identify
//     anyone, and never to generalise beyond "people who explained their vote".
//   * The result is shown labelled as AI-generated, and only to people who voted.
//
// Who can call it: anyone with a session (guests included). It does nothing
// unless the database says a summary is due (enough POVs, and enough new ones
// since the last summary), and a job is claimed for 10 minutes so repeated calls
// cost nothing. The service role is used only here, on the server, to read POV
// texts through service_claim_pov_summary; it never reaches the browser.
//
// Setup: add an ANTHROPIC_API_KEY secret to this function in Supabase.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = 'claude-opus-5-5';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const SYSTEM = `You summarise the reasons people gave for their vote on an opinion poll.

You receive the poll question, each answer option with its vote count, and a list of short reasons ("POVs") that voters wrote, each tagged with the option they chose.

Rules you must follow:
- Use only what the POVs say. Never invent a reason, statistic or opinion that is not in them.
- Never quote a POV word for word and never include names, places of work, contact details or anything that could identify a person. Paraphrase.
- Ignore POVs that are off-topic, abusive or spam. Do not repeat insults or slurs.
- People who wrote a POV are a self-selected group. Never say "Indians think", "most people" or "the public"; say "people who explained their vote" or "voters who chose X".
- Keep each point short (under 25 words) and neutral in tone. Do not take sides or say which answer is right.
- If an option has no POVs, leave its reasons empty.
- Minority views: reasons that only a few people gave but that differ from the main arguments. Leave empty if there are none.
- Disagreements: where reasons on different sides directly contradict each other. Common ground: concerns or values that people on different sides share. Leave either empty if the POVs do not show any.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['overview', 'by_option', 'minority_views', 'disagreements', 'common_ground'],
  properties: {
    overview: { type: 'string', description: 'Two sentences on the overall pattern in the reasons.' },
    by_option: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['option', 'reasons'],
        properties: {
          option: { type: 'string', description: 'The option text exactly as given.' },
          reasons: { type: 'array', items: { type: 'string' }, description: 'Up to 4 main reasons, most common first.' },
        },
      },
    },
    minority_views: { type: 'array', items: { type: 'string' } },
    disagreements: { type: 'array', items: { type: 'string' } },
    common_ground: { type: 'array', items: { type: 'string' } },
  },
} as const;

type Job = { question: string; pov_count: number; options: { id: string; text: string; votes: number }[]; povs: { option_id: string; text: string }[] };
type Summary = { overview: string; by_option: { option: string; reasons: string[] }[]; minority_views: string[]; disagreements: string[]; common_ground: string[] };

const clean = (items: unknown, max: number) =>
  (Array.isArray(items) ? items : []).filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, max).map((s) => s.trim().slice(0, 240));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  let pollId = '';
  try {
    pollId = String((await req.json()).poll_id ?? '');
  } catch {
    return reply(400, { error: 'Send { "poll_id": "..." }.' });
  }
  if (!/^[0-9a-f-]{36}$/i.test(pollId)) return reply(400, { error: 'That poll id is not valid.' });

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return reply(503, { error: 'AI summaries are not set up yet.' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: job, error } = await db.rpc('service_claim_pov_summary', { p_poll_id: pollId });
  if (error) return reply(500, { error: 'The poll could not be read.' });
  if (!job) return reply(200, { ok: true, updated: false }); // not due, or another request is already writing it

  const j = job as Job;
  const optionText = new Map(j.options.map((o) => [o.id, o.text]));
  const input = {
    question: j.question,
    options: j.options.map((o) => ({ option: o.text, votes: o.votes })),
    povs: j.povs.map((p) => ({ chose: optionText.get(p.option_id) ?? 'unknown', reason: p.text })),
  };

  const fail = async (status: number, message: string) => {
    await db.rpc('service_save_pov_summary', { p_poll_id: pollId, p_summary: null, p_pov_count: 0, p_model: MODEL, p_error: message });
    return reply(status, { error: message });
  };

  const client = new Anthropic({ apiKey });
  let parsed: Summary;
  let model = MODEL;
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      // If the model declines, the API retries on a suitable fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: `Poll and reasons (JSON):\n${JSON.stringify(input)}` }],
    } as any);
    if (response.stop_reason === 'refusal') return await fail(422, 'The AI model declined to summarise this poll.');
    const text = response.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
    parsed = JSON.parse(text);
    model = response.model ?? MODEL;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return await fail(503, 'The ANTHROPIC_API_KEY secret was rejected.');
    if (err instanceof Anthropic.RateLimitError) return await fail(429, 'The AI service is busy.');
    if (err instanceof Anthropic.APIError) return await fail(502, `The AI service returned an error (${err.status}).`);
    if (err instanceof SyntaxError) return await fail(502, 'The AI model returned an unreadable summary.');
    return await fail(502, 'The AI service could not be reached.');
  }

  // Keep only options that really exist on the poll, in the poll's order.
  const known = new Set(j.options.map((o) => o.text));
  const byOption = new Map((parsed.by_option ?? []).filter((o) => known.has(o.option)).map((o) => [o.option, clean(o.reasons, 4)]));
  const summary: Summary = {
    overview: String(parsed.overview ?? '').trim().slice(0, 500),
    by_option: j.options.map((o) => ({ option: o.text, reasons: byOption.get(o.text) ?? [] })),
    minority_views: clean(parsed.minority_views, 3),
    disagreements: clean(parsed.disagreements, 3),
    common_ground: clean(parsed.common_ground, 3),
  };
  if (!summary.overview) return await fail(502, 'The AI model returned an empty summary.');

  const { error: saveError } = await db.rpc('service_save_pov_summary', {
    p_poll_id: pollId, p_summary: summary, p_pov_count: j.pov_count, p_model: model, p_error: null,
  });
  if (saveError) return reply(500, { error: 'The summary was written but could not be saved.' });
  return reply(200, { ok: true, updated: true });
});
