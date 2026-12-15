import { supabase } from './supabase';
import { AppError } from './util';

/* eslint-disable @typescript-eslint/no-explicit-any */

export type ProjectStatus = 'draft' | 'active' | 'paused' | 'completed' | 'report_generated';
export type QuestionKind = 'yes_no' | 'single_choice' | 'multi_choice' | 'rating' | 'preference';

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  paused: 'Paused',
  completed: 'Completed',
  report_generated: 'Report generated',
};

export const KIND_LABEL: Record<QuestionKind, string> = {
  yes_no: 'Yes / No',
  single_choice: 'Multiple choice (one answer)',
  multi_choice: 'Multiple choice (several answers)',
  rating: 'Rating',
  preference: 'Preference ranking',
};

export interface BusinessClient {
  id: string;
  name: string;
  industry: string;
  contactName: string;
  contactEmail: string;
  notes: string;
  isActive: boolean;
  createdAt: string;
}

export interface ResearchProject {
  id: string;
  clientId: string;
  clientName: string;
  title: string;
  industry: string;
  objective: string;
  targetAudience: string;
  geography: string;
  startAt: string | null;
  endAt: string | null;
  responseTarget: number;
  status: ProjectStatus;
  createdAt: string;
}

export interface SurveyQuestionInput {
  id?: string;
  kind: QuestionKind;
  prompt: string;
  options: { id?: string; text: string }[];
  ratingMax: 5 | 10;
  required: boolean;
  isSegment: boolean;
}

export interface Survey {
  id: string;
  projectId: string;
  title: string;
  intro: string;
  slug: string;
  sponsorLabel: string;
  questions: (SurveyQuestionInput & { id: string })[];
  responses: number;
}

// --------------------------------------------------------------- results

export interface OptionResult {
  id: string;
  text: string;
  count?: number;
  pct: number;
  firstChoice?: number;
  avgRank?: number;
}
export interface SegmentResult {
  id: string;
  text: string;
  n: number;
  suppressed: boolean;
  options: { id: string; pct: number }[] | null;
  average: number | null;
}
export interface QuestionResult {
  id: string;
  prompt: string;
  kind: QuestionKind;
  required: boolean;
  isSegment: boolean;
  ratingMax: number | null;
  answered: number;
  options: OptionResult[];
  average: number | null;
  distribution: { value: number; count: number }[];
  daily: { day: string; counts: Record<string, number> }[];
  segments: SegmentResult[] | null;
}
export interface SurveyResult {
  id: string;
  title: string;
  slug: string;
  sponsorLabel: string;
  responses: number;
  segmentQuestionId: string | null;
  questions: QuestionResult[];
}
export interface ProjectResults {
  project: {
    id: string;
    title: string;
    industry: string;
    objective: string;
    targetAudience: string;
    geography: string;
    startAt: string | null;
    endAt: string | null;
    responseTarget: number;
    status: ProjectStatus;
    accepting: boolean;
    client: { id: string; name: string; industry: string } | null;
  };
  responses: number;
  firstResponseAt: string | null;
  lastResponseAt: string | null;
  moe95: number | null;
  minSegment: number;
  daily: { day: string; n: number }[];
  surveys: SurveyResult[];
  generatedAt?: string;
}

const n = (v: unknown) => Number(v ?? 0);

/** Parses the JSON built by private.project_results() (also stored as a report snapshot). */
export function parseResults(d: any): ProjectResults {
  const p = d.project ?? {};
  return {
    project: {
      id: p.id,
      title: p.title ?? '',
      industry: p.industry ?? '',
      objective: p.objective ?? '',
      targetAudience: p.target_audience ?? '',
      geography: p.geography ?? '',
      startAt: p.start_at ?? null,
      endAt: p.end_at ?? null,
      responseTarget: n(p.response_target),
      status: p.status,
      accepting: !!p.accepting,
      client: p.client ?? null,
    },
    responses: n(d.responses),
    firstResponseAt: d.first_response_at ?? null,
    lastResponseAt: d.last_response_at ?? null,
    moe95: d.moe_95 == null ? null : n(d.moe_95),
    minSegment: n(d.min_segment) || 30,
    daily: ((d.daily ?? []) as any[]).map((x) => ({ day: x.day, n: n(x.n) })),
    generatedAt: d.generated_at,
    surveys: ((d.surveys ?? []) as any[]).map((s) => ({
      id: s.id,
      title: s.title,
      slug: s.slug,
      sponsorLabel: s.sponsor_label,
      responses: n(s.responses),
      segmentQuestionId: s.segment_question_id ?? null,
      questions: ((s.questions ?? []) as any[]).map((q) => ({
        id: q.id,
        prompt: q.prompt,
        kind: q.kind,
        required: !!q.required,
        isSegment: !!q.is_segment,
        ratingMax: q.rating_max ?? null,
        answered: n(q.answered),
        options: ((q.options ?? []) as any[]).map((o) => ({
          id: o.id,
          text: o.text,
          count: o.count == null ? undefined : n(o.count),
          pct: n(o.pct),
          firstChoice: o.first_choice == null ? undefined : n(o.first_choice),
          avgRank: o.avg_rank == null ? undefined : n(o.avg_rank),
        })),
        average: q.average == null ? null : n(q.average),
        distribution: ((q.distribution ?? []) as any[]).map((x) => ({ value: n(x.value), count: n(x.count) })),
        daily: ((q.daily ?? []) as any[]).map((x) => ({ day: x.day, counts: Object.fromEntries(Object.entries(x.counts ?? {}).map(([k, v]) => [k, n(v)])) })),
        segments: q.segments
          ? (q.segments as any[]).map((g) => ({
              id: g.id,
              text: g.text,
              n: n(g.n),
              suppressed: !!g.suppressed,
              options: g.options ? (g.options as any[]).map((o) => ({ id: o.id, pct: n(o.pct) })) : null,
              average: g.average == null ? null : n(g.average),
            }))
          : null,
      })),
    })),
  };
}

// ---------------------------------------------------------- observations

export interface Observation {
  text: string;
  /** Which question it comes from, for linking. */
  questionId?: string;
}

const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

/**
 * Plain statements read straight off the numbers. No causes, no projections,
 * no claims about anyone outside the sample.
 */
export function observations(r: ProjectResults): Observation[] {
  const out: Observation[] = [];
  if (r.responses === 0) return [{ text: 'No responses were collected.' }];
  out.push({
    text:
      `${r.responses.toLocaleString('en-IN')} responses were collected` +
      (r.project.responseTarget > 0 ? `, ${Math.round((r.responses / r.project.responseTarget) * 100)}% of the target of ${r.project.responseTarget.toLocaleString('en-IN')}.` : '.'),
  });
  for (const s of r.surveys) {
    for (const q of s.questions) {
      if (q.answered === 0 || q.isSegment) continue;
      if (q.kind === 'rating' && q.average != null) {
        const top = q.distribution.filter((d) => d.value >= (q.ratingMax ?? 5) - 1).reduce((t, d) => t + d.count, 0);
        out.push({
          questionId: q.id,
          text: `"${q.prompt}": average rating ${q.average} out of ${q.ratingMax}; ${pct((top / q.answered) * 100)} gave one of the top two ratings (n = ${q.answered}).`,
        });
        continue;
      }
      const sorted = [...q.options].sort((a, b) => b.pct - a.pct);
      const [a, b] = sorted;
      if (!a) continue;
      if (q.kind === 'preference') {
        const best = [...q.options].sort((x, y) => (x.avgRank ?? 99) - (y.avgRank ?? 99))[0];
        out.push({
          questionId: q.id,
          text: `"${q.prompt}": "${a.text}" was ranked first most often (${pct(a.pct)}); "${best.text}" had the best average rank (${best.avgRank}) (n = ${q.answered}).`,
        });
        continue;
      }
      if (q.kind === 'multi_choice') {
        out.push({
          questionId: q.id,
          text: `"${q.prompt}": "${a.text}" was selected by ${pct(a.pct)} of respondents` + (b ? `, followed by "${b.text}" at ${pct(b.pct)}` : '') + ` (respondents could choose more than one; n = ${q.answered}).`,
        });
        continue;
      }
      const gap = b ? a.pct - b.pct : 100;
      const lead = a.pct > 50 ? 'a majority' : 'the largest share';
      out.push({
        questionId: q.id,
        text:
          gap < (r.moe95 ?? 0)
            ? `"${q.prompt}": "${a.text}" (${pct(a.pct)}) and "${b.text}" (${pct(b.pct)}) are within the margin of error of each other (n = ${q.answered}).`
            : `"${q.prompt}": ${lead} chose "${a.text}" (${pct(a.pct)})` + (b ? `, ahead of "${b.text}" (${pct(b.pct)})` : '') + ` (n = ${q.answered}).`,
      });
    }
  }
  return out;
}

/** Standard limitations, derived from how the data was actually collected. */
export function limitations(r: ProjectResults): string[] {
  const list = [
    'Respondents chose to take part on the KyaBolte platform. They are a self-selected online sample, not a random sample of any population, and results are not weighted.',
    'No demographic details (age, gender, income, location) were verified. Any breakdown uses only what respondents chose to answer.',
    'Each account can respond once. Guest accounts are tied to a browser, so one person using several browsers or devices could respond more than once.',
  ];
  if (r.moe95 != null) {
    list.push(`For reference only: a simple random sample of this size would have a margin of error of up to ±${r.moe95} percentage points at 95% confidence. Because this sample is self-selected, the true uncertainty is likely larger.`);
  }
  const suppressed = r.surveys.some((s) => s.questions.some((q) => q.segments?.some((g) => g.suppressed)));
  if (suppressed) list.push(`Groups with fewer than ${r.minSegment} responses are not broken down, because their percentages would be unreliable.`);
  if (r.responses < 100) list.push('With fewer than 100 responses, small differences between options should not be treated as meaningful.');
  return list;
}

export function methodology(r: ProjectResults): string {
  const range = r.firstResponseAt && r.lastResponseAt ? `${formatDay(r.firstResponseAt)} to ${formatDay(r.lastResponseAt)}` : 'the campaign period';
  const qs = r.surveys.reduce((t, s) => t + s.questions.length, 0);
  return (
    `An online survey of ${qs} question${qs === 1 ? '' : 's'} ran on KyaBolte from ${range}, clearly labelled as sponsored research. ` +
    `Participation was voluntary and anonymous; respondents did not need to share personal information. ` +
    `Each response was validated on the server (answers must match the question's options, required questions must be answered, one response per account). ` +
    `Percentages are of respondents who answered each question. Sponsored research is stored separately from KyaBolte's public polls and does not affect their results.`
  );
}

export const formatDay = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

// ------------------------------------------------------------------- CSV

function csvCell(v: unknown): string {
  const s = v == null ? '' : String(v);
  // Guard against spreadsheet formula injection from free text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name.replace(/[^a-z0-9-_.]+/gi, '-').toLowerCase();
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Aggregated results as CSV rows: one row per question and option. */
export function resultsCsv(r: ProjectResults): (string | number | null)[][] {
  const rows: (string | number | null)[][] = [['Survey', 'Question', 'Type', 'Answered', 'Option', 'Count', 'Percent', 'Average rank', 'Average rating']];
  for (const s of r.surveys) {
    for (const q of s.questions) {
      if (q.kind === 'rating') {
        for (const d of q.distribution) rows.push([s.title, q.prompt, KIND_LABEL[q.kind], q.answered, String(d.value), d.count, q.answered ? Math.round((d.count / q.answered) * 1000) / 10 : 0, null, q.average]);
      } else {
        for (const o of q.options) rows.push([s.title, q.prompt, KIND_LABEL[q.kind], q.answered, o.text, o.count ?? o.firstChoice ?? null, o.pct, o.avgRank ?? null, null]);
      }
    }
  }
  return rows;
}

// --------------------------------------------------------------- admin API

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

const toClient = (c: any): BusinessClient => ({
  id: c.id,
  name: c.name,
  industry: c.industry ?? '',
  contactName: c.contact_name ?? '',
  contactEmail: c.contact_email ?? '',
  notes: c.notes ?? '',
  isActive: c.is_active,
  createdAt: c.created_at,
});

export async function listClients(): Promise<BusinessClient[]> {
  const { data, error } = await supabase.from('business_clients').select('*').order('name');
  if (error) throw error;
  return (data ?? []).map(toClient);
}

export async function saveClient(c: Omit<BusinessClient, 'id' | 'createdAt'> & { id?: string }): Promise<string> {
  const row = {
    name: c.name.trim(),
    industry: c.industry.trim(),
    contact_name: c.contactName.trim(),
    contact_email: c.contactEmail.trim() || null,
    notes: c.notes.trim(),
    is_active: c.isActive,
  };
  const q = c.id ? supabase.from('business_clients').update(row).eq('id', c.id) : supabase.from('business_clients').insert(row);
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The client could not be saved.');
  return data[0].id;
}

export async function listClientAccess(clientId: string): Promise<{ id: string; email: string; createdAt: string }[]> {
  const rows = await rpc<any[]>('admin_client_access', { p_client_id: clientId });
  return rows.map((r) => ({ id: r.id, email: r.email, createdAt: r.created_at }));
}
export const grantClientAccess = (clientId: string, email: string) => rpc<void>('admin_grant_client_access', { p_client_id: clientId, p_email: email });
export async function revokeClientAccess(id: string) {
  const { error } = await supabase.from('client_access').delete().eq('id', id);
  if (error) throw error;
}

const toProject = (p: any): ResearchProject => ({
  id: p.id,
  clientId: p.client_id,
  clientName: p.business_clients?.name ?? '',
  title: p.title,
  industry: p.industry ?? '',
  objective: p.objective ?? '',
  targetAudience: p.target_audience ?? '',
  geography: p.geography ?? '',
  startAt: p.start_at,
  endAt: p.end_at,
  responseTarget: p.response_target,
  status: p.status,
  createdAt: p.created_at,
});

export async function listProjects(): Promise<(ResearchProject & { responses: number })[]> {
  const { data, error } = await supabase
    .from('research_projects')
    .select('*, business_clients(name), research_responses(count)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((p: any) => ({ ...toProject(p), responses: n(p.research_responses?.[0]?.count) }));
}

export async function getProject(id: string): Promise<ResearchProject | null> {
  const { data, error } = await supabase.from('research_projects').select('*, business_clients(name)').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toProject(data) : null;
}

export async function saveProject(p: Omit<ResearchProject, 'id' | 'clientName' | 'createdAt'> & { id?: string }): Promise<string> {
  const row = {
    client_id: p.clientId,
    title: p.title.trim(),
    industry: p.industry.trim(),
    objective: p.objective.trim(),
    target_audience: p.targetAudience.trim(),
    geography: p.geography.trim(),
    start_at: p.startAt,
    end_at: p.endAt,
    response_target: p.responseTarget,
  };
  // Status changes go through setProjectStatus, so saving details never undoes a status change made meanwhile.
  const q = p.id ? supabase.from('research_projects').update(row).eq('id', p.id) : supabase.from('research_projects').insert({ ...row, status: 'draft' });
  const { data, error } = await q.select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The project could not be saved.');
  return data[0].id;
}

export async function setProjectStatus(id: string, status: ProjectStatus) {
  const { data, error } = await supabase.from('research_projects').update({ status }).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The status could not be changed.');
}

export async function deleteProject(id: string) {
  const { data, error } = await supabase.from('research_projects').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The project could not be deleted.');
}

export async function listSurveys(projectId: string): Promise<Survey[]> {
  const { data, error } = await supabase
    .from('research_surveys')
    .select('*, research_questions(*), research_responses(count)')
    .eq('project_id', projectId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []).map((s: any) => ({
    id: s.id,
    projectId: s.project_id,
    title: s.title,
    intro: s.intro,
    slug: s.slug,
    sponsorLabel: s.sponsor_label,
    responses: n(s.research_responses?.[0]?.count),
    questions: [...(s.research_questions ?? [])]
      .sort((a: any, b: any) => a.position - b.position)
      .map((q: any) => ({
        id: q.id,
        kind: q.kind,
        prompt: q.prompt,
        options: q.options ?? [],
        ratingMax: q.rating_max === 10 ? 10 : 5,
        required: q.required,
        isSegment: q.is_segment,
      })),
  }));
}

export async function saveSurvey(input: { id?: string; projectId: string; title: string; intro: string; sponsorLabel: string; questions: SurveyQuestionInput[] }) {
  return rpc<{ id: string; slug: string; questions_locked: boolean }>('admin_save_survey', {
    p: {
      id: input.id ?? null,
      project_id: input.projectId,
      title: input.title,
      intro: input.intro,
      sponsor_label: input.sponsorLabel,
      questions: input.questions.map((q) => ({
        kind: q.kind,
        prompt: q.prompt,
        options: q.kind === 'yes_no' || q.kind === 'rating' ? [] : q.options.map((o) => ({ id: o.id, text: o.text })),
        rating_max: q.ratingMax,
        required: q.required,
        is_segment: q.isSegment,
      })),
    },
  });
}

export async function deleteSurvey(id: string) {
  const { data, error } = await supabase.from('research_surveys').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The survey could not be deleted.');
}

export const fetchProjectResults = async (id: string) => parseResults(await rpc<any>('admin_project_results', { p_project_id: id }));
export const exportResponses = (id: string) => rpc<any[]>('admin_export_responses', { p_project_id: id });

// ---------------------------------------------------------------- reports

export interface Report {
  id: string;
  projectId: string;
  version: number;
  title: string;
  snapshot: ProjectResults;
  analystNotes: string;
  conclusion: string;
  aiSummary: string | null;
  aiModel: string | null;
  aiGeneratedAt: string | null;
  generatedAt: string;
  shareToken?: string | null;
  shareExpiresAt?: string | null;
}

export function parseReport(r: any): Report {
  return {
    id: r.id,
    projectId: r.project_id,
    version: r.version,
    title: r.title,
    snapshot: parseResults(r.snapshot),
    analystNotes: r.analyst_notes ?? '',
    conclusion: r.conclusion ?? '',
    aiSummary: r.ai_summary ?? null,
    aiModel: r.ai_model ?? null,
    aiGeneratedAt: r.ai_generated_at ?? null,
    generatedAt: r.generated_at,
    shareToken: r.share_token,
    shareExpiresAt: r.share_expires_at,
  };
}

export async function listReports(projectId?: string): Promise<(Omit<Report, 'snapshot'> & { projectTitle: string; clientName: string; responses: number })[]> {
  let q = supabase
    .from('research_reports')
    .select('id, project_id, version, title, analyst_notes, conclusion, ai_summary, ai_model, ai_generated_at, generated_at, share_token, share_expires_at, responses:snapshot->responses, research_projects(title, business_clients(name))')
    .order('generated_at', { ascending: false });
  if (projectId) q = q.eq('project_id', projectId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((r: any) => ({
    ...parseReport({ ...r, snapshot: {} }),
    projectTitle: r.research_projects?.title ?? '',
    clientName: r.research_projects?.business_clients?.name ?? '',
    responses: n(r.responses),
  }));
}

export async function getReport(id: string): Promise<Report | null> {
  const { data, error } = await supabase.from('research_reports').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? parseReport(data) : null;
}

export const generateReport = (projectId: string) => rpc<{ id: string; version: number }>('admin_generate_report', { p_project_id: projectId });

export async function saveReportText(id: string, patch: { title: string; analystNotes: string; conclusion: string }) {
  const { data, error } = await supabase
    .from('research_reports')
    .update({ title: patch.title.trim(), analyst_notes: patch.analystNotes.trim(), conclusion: patch.conclusion.trim() })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data?.length) throw new AppError('The report could not be saved.');
}

export const shareReport = (id: string, days: number) => rpc<{ token: string; expires_at: string }>('admin_share_report', { p_report_id: id, p_days: days });
export const revokeReportShare = (id: string) => rpc<void>('admin_revoke_report_share', { p_report_id: id });
export const reportLink = (token: string) => `${window.location.origin}/reports/${token}`;

/** Asks the research-summary Edge Function for an AI summary of the frozen numbers. */
export async function requestAiSummary(reportId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('research-summary', { body: { report_id: reportId } });
  if (error) {
    let message = error.message;
    try {
      const body = await (error as any).context?.json?.();
      if (body?.error) message = body.error;
    } catch {
      // keep the original message
    }
    throw new AppError(message);
  }
  if ((data as any)?.error) throw new AppError((data as any).error);
}

// ------------------------------------------------------- public & clients

export interface PublicSurvey {
  id: string;
  slug: string;
  title: string;
  intro: string;
  sponsorLabel: string;
  accepting: boolean;
  endsAt: string | null;
  alreadyResponded: boolean;
  questions: { id: string; kind: QuestionKind; prompt: string; options: { id: string; text: string }[]; ratingMax: number | null; required: boolean }[];
}

export async function fetchPublicSurvey(slug: string): Promise<PublicSurvey | null> {
  const d = await rpc<any>('get_research_survey', { p_slug: slug });
  if (!d) return null;
  return {
    id: d.id,
    slug: d.slug,
    title: d.title,
    intro: d.intro,
    sponsorLabel: d.sponsor_label,
    accepting: !!d.accepting,
    endsAt: d.ends_at,
    alreadyResponded: !!d.already_responded,
    questions: (d.questions as any[]).map((q) => ({ id: q.id, kind: q.kind, prompt: q.prompt, options: q.options ?? [], ratingMax: q.rating_max, required: q.required })),
  };
}

export type Answer = { question_id: string; option_id?: string; option_ids?: string[]; rating?: number; ranking?: string[] };

export async function submitSurvey(slug: string, answers: Answer[]) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw new AppError("Responses aren't available right now. Please try again in a moment.");
  }
  await rpc('submit_research_response', { p_slug: slug, p_answers: answers });
}

export async function fetchSharedReport(token: string): Promise<Report | null> {
  const d = await rpc<any>('get_shared_report', { p_token: token });
  return d ? parseReport(d) : null;
}

export interface ClientProject {
  id: string;
  title: string;
  status: ProjectStatus;
  startAt: string | null;
  endAt: string | null;
  responseTarget: number;
  accepting: boolean;
  client: string;
  responses: number;
  reports: { id: string; version: number; title: string; generatedAt: string }[];
}

export async function fetchClientProjects(): Promise<ClientProject[]> {
  const rows = await rpc<any[]>('client_my_projects');
  return rows.map((p) => ({
    id: p.id,
    title: p.title,
    status: p.status,
    startAt: p.start_at,
    endAt: p.end_at,
    responseTarget: n(p.response_target),
    accepting: !!p.accepting,
    client: p.client,
    responses: n(p.responses),
    reports: ((p.reports ?? []) as any[]).map((r) => ({ id: r.id, version: r.version, title: r.title, generatedAt: r.generated_at })),
  }));
}
export const fetchClientResults = async (id: string) => parseResults(await rpc<any>('client_project_results', { p_project_id: id }));
export const fetchClientReport = async (id: string) => parseReport(await rpc<any>('client_get_report', { p_report_id: id }));
export const fetchMyClientAccess = () => rpc<{ client_id: string; name: string }[]>('my_client_access');
