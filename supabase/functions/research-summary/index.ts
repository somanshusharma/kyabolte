// research-summary: writes an AI interpretation of one research report.
//
// Grounding rules:
//   * The model sees only the report's frozen snapshot (the same numbers the report shows).
//   * It is told not to add causes, demographics, market sizes or anything not in the data.
//   * The result is stored in its own field and always shown labelled "AI interpretation".
//
// Security: runs with the caller's own JWT and the public anon key, never the
// service role. Reading the report and saving the summary both go through row
// level security and admin-only database functions, so only admins can use it.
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

const SYSTEM = `You write short interpretations of market-research survey results for a business client.

Rules you must follow:
- Use only the numbers in the data you are given. Do not invent, estimate or extrapolate any figure.
- Do not claim anything about demographics, regions, income or any group unless a breakdown for it is in the data. Groups marked "suppressed" have too few responses: do not discuss them.
- Respondents are a self-selected online sample. Never generalise to "Indians", "consumers" or any population; say "respondents".
- Do not state causes or motives. You may suggest a possible explanation only if you clearly mark it as a possibility to test, not a finding.
- If two options differ by less than the margin of error given, say the difference is too small to call.
- If responses are few (under 100), say results are indicative only.
- No market sizing, forecasts or recommendations that the data cannot support.

Write plain text, no markdown headings or tables, under 250 words:
1. Two or three sentences on the main pattern in the results.
2. Up to four short bullet points ("- ") with the most notable results, each citing its percentage and question.
3. One sentence on how much weight the results can bear, given the sample.`;

/** Keeps the snapshot small and free of internal ids. */
function compact(snapshot: Record<string, any>) {
  const p = snapshot.project ?? {};
  return {
    project: { title: p.title, objective: p.objective, target_audience_brief: p.target_audience, geography_brief: p.geography, client: p.client?.name },
    responses: snapshot.responses,
    collected: { first: snapshot.first_response_at, last: snapshot.last_response_at },
    margin_of_error_95_points: snapshot.moe_95,
    min_group_size_shown: snapshot.min_segment,
    surveys: (snapshot.surveys ?? []).map((s: any) => ({
      title: s.title,
      responses: s.responses,
      questions: (s.questions ?? []).map((q: any) => ({
        question: q.prompt,
        type: q.kind,
        answered: q.answered,
        used_for_breakdowns: q.is_segment || undefined,
        options: (q.options ?? []).map((o: any) => ({ text: o.text, count: o.count, pct: o.pct, ranked_first: o.first_choice, avg_rank: o.avg_rank })),
        average_rating: q.average ?? undefined,
        rating_scale_max: q.rating_max ?? undefined,
        rating_distribution: q.distribution ?? undefined,
        breakdown: q.segments
          ? q.segments.map((g: any) => (g.suppressed ? { group: g.text, n: g.n, suppressed: true } : { group: g.text, n: g.n, option_pct: g.options, average: g.average }))
          : undefined,
      })),
    })),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Use POST.' });

  const auth = req.headers.get('Authorization');
  if (!auth) return reply(401, { error: 'Sign in as an admin first.' });

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return reply(503, { error: 'AI summaries are not set up yet. Add an ANTHROPIC_API_KEY secret to the research-summary Edge Function in Supabase.' });

  let reportId = '';
  try {
    reportId = String((await req.json()).report_id ?? '');
  } catch {
    return reply(400, { error: 'Send { "report_id": "..." }.' });
  }
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) return reply(400, { error: 'That report id is not valid.' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });

  const { data: isAdmin } = await db.rpc('is_admin');
  if (!isAdmin) return reply(403, { error: 'Only admins can write AI summaries.' });

  const { data: report, error } = await db.from('research_reports').select('id, title, snapshot').eq('id', reportId).maybeSingle();
  if (error) return reply(500, { error: 'The report could not be read.' });
  if (!report) return reply(404, { error: 'This report no longer exists.' });
  if (!report.snapshot?.responses) return reply(400, { error: 'This report has no responses to summarise.' });

  const client = new Anthropic({ apiKey });
  let text = '';
  let model = MODEL;
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'medium' },
      // If the model declines, the API retries on a suitable fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content: `Survey results (JSON):\n${JSON.stringify(compact(report.snapshot))}` }],
    } as any);
    if (response.stop_reason === 'refusal') return reply(422, { error: 'The AI model declined to summarise this report. Write the analysis by hand instead.' });
    text = response.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
    model = response.model ?? MODEL;
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) return reply(503, { error: 'The ANTHROPIC_API_KEY secret was rejected. Check it in Supabase.' });
    if (err instanceof Anthropic.RateLimitError) return reply(429, { error: 'The AI service is busy. Try again in a minute.' });
    if (err instanceof Anthropic.APIError) return reply(502, { error: `The AI service returned an error (${err.status}). Try again later.` });
    return reply(502, { error: 'The AI service could not be reached. Try again later.' });
  }
  if (!text) return reply(502, { error: 'The AI model returned no text. Try again.' });

  const { error: saveError } = await db.rpc('admin_set_report_ai_summary', { p_report_id: reportId, p_summary: text, p_model: model });
  if (saveError) return reply(500, { error: 'The summary was written but could not be saved.' });
  return reply(200, { ok: true, model });
});
