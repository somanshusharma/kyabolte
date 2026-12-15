import { ArrowDown, ArrowLeft, ArrowUp, Check, Copy, Download, ExternalLink, FileText, Lock, Plus, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  deleteProject,
  deleteSurvey,
  downloadCsv,
  exportResponses,
  fetchProjectResults,
  generateReport,
  getProject,
  grantClientAccess,
  KIND_LABEL,
  listClientAccess,
  listClients,
  listProjects,
  listReports,
  listSurveys,
  resultsCsv,
  revokeClientAccess,
  saveClient,
  saveProject,
  saveSurvey,
  setProjectStatus,
  STATUS_LABEL,
  type BusinessClient,
  type ProjectStatus,
  type QuestionKind,
  type ResearchProject,
  type SurveyQuestionInput,
} from '../../lib/research';
import { copyText } from '../../lib/share';
import { formatCount, formatDateTime, fromLocalInput, friendlyError, toLocalInput } from '../../lib/util';
import { ResultsView } from '../../research/Results';
import { EmptyState, ErrorNote, Header, Loading, Panel, Pill, Retry, StatTile, Toggle, ghost, input, label, primary, small, useLoad } from '../ui';

export const surveyLink = (slug: string) => `${window.location.origin}/r/${slug}`;

const STATUS_TONE: Record<ProjectStatus, 'stone' | 'green' | 'amber' | 'teal' | 'brand'> = {
  draft: 'stone',
  active: 'green',
  paused: 'amber',
  completed: 'teal',
  report_generated: 'brand',
};
export const StatusPill = ({ status }: { status: ProjectStatus }) => <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>;

function Field({ id, text, hint, children }: { id: string; text: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={label}>{text}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

function CopyButton({ text, children = 'Copy link' }: { text: string; children?: ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={small} onClick={() => void copyText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
      {done ? <Check size={15} /> : <Copy size={15} />} {done ? 'Copied' : children}
    </button>
  );
}

// ------------------------------------------------------------------ studio

export function StudioPage() {
  const projects = useLoad(listProjects, []);
  const clients = useLoad(listClients, []);
  const reports = useLoad(() => listReports(), []);
  const list = projects.data ?? [];
  const order: ProjectStatus[] = ['active', 'paused', 'draft', 'completed', 'report_generated'];

  return (
    <div className="space-y-5">
      <Header title="Business Insights Studio" subtitle="Sponsored research for brands and organisations. Kept apart from public polls: research never changes organic results.">
        <Link to="/admin/projects/new" className={primary}><Plus size={18} /> New project</Link>
      </Header>
      {projects.error && <Retry error={projects.error} onRetry={projects.reload} />}
      {!projects.data && !projects.error && <Loading what="projects" />}
      {projects.data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Active projects" value={list.filter((p) => p.status === 'active').length} hint={`${list.length} in total`} />
            <StatTile label="Responses collected" value={list.reduce((s, p) => s + p.responses, 0)} hint="across all projects" />
            <StatTile label="Clients" value={clients.data?.length ?? '–'} hint={`${clients.data?.filter((c) => c.isActive).length ?? 0} active`} />
            <StatTile label="Reports" value={reports.data?.length ?? '–'} hint={`${reports.data?.filter((r) => r.shareToken).length ?? 0} with a share link`} />
          </div>

          {!list.length && (
            <EmptyState title="No research projects yet">
              Add a client, then create a project with its objective, audience, dates and response target. Build the survey, launch it, and generate a report when it ends.
            </EmptyState>
          )}
          {order.map((st) => {
            const group = list.filter((p) => p.status === st);
            if (!group.length) return null;
            return (
              <Panel key={st} title={`${STATUS_LABEL[st]} (${group.length})`}>
                <ul className="divide-y divide-stone-100">
                  {group.map((p) => <ProjectRow key={p.id} p={p} />)}
                </ul>
              </Panel>
            );
          })}

          <Panel title="Rules every project follows">
            <ul className="space-y-2 text-sm text-stone-700">
              {[
                'Every survey shows a sponsor label to respondents, for example “Sponsored research by Acme Foods”.',
                'Research answers are stored separately from public polls. A client cannot add, change or weight organic votes.',
                'Every answer is validated in the database: it must match the question, required questions must be answered, and each account responds once.',
                'Breakdowns hide any group with fewer than 30 responses. No demographics are inferred.',
                'Clients see only their own projects, through the client portal, and never platform analytics.',
              ].map((t) => <li key={t} className="flex gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0 text-teal-700" aria-hidden />{t}</li>)}
            </ul>
          </Panel>
        </>
      )}
    </div>
  );
}

function ProjectRow({ p }: { p: ResearchProject & { responses: number } }) {
  const progress = p.responseTarget ? Math.min(100, (p.responses / p.responseTarget) * 100) : null;
  return (
    <li className="py-3">
      <Link to={`/admin/projects/${p.id}`} className="block rounded-lg hover:bg-stone-50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-cocoa">{p.title}</p>
            <p className="text-sm text-stone-600">{p.clientName}{p.industry ? ` · ${p.industry}` : ''}{p.endAt ? ` · ends ${formatDateTime(p.endAt)}` : ''}</p>
          </div>
          <div className="flex items-center gap-3">
            <StatusPill status={p.status} />
            <span className="text-sm tabular-nums text-stone-700"><b className="text-cocoa">{formatCount(p.responses)}</b>{p.responseTarget ? ` / ${formatCount(p.responseTarget)}` : ''}</span>
          </div>
        </div>
        {progress != null && <div className="mt-2 h-1.5 rounded-full bg-stone-100"><div className="h-1.5 rounded-full bg-teal-700" style={{ width: `${progress}%` }} /></div>}
      </Link>
    </li>
  );
}

// ----------------------------------------------------------------- clients

const blankClient = { name: '', industry: '', contactName: '', contactEmail: '', notes: '', isActive: true };

function ClientForm({ initial, onSaved, onCancel }: { initial?: BusinessClient; onSaved: (id: string) => void; onCancel?: () => void }) {
  const [c, setC] = useState(initial ?? { ...blankClient, id: undefined as string | undefined, createdAt: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof blankClient) => (e: { target: { value: string } }) => setC({ ...c, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSaved(await saveClient(c));
    } catch (err) {
      setError(/contact_email/.test(String((err as Error).message)) ? 'Enter a valid contact email, or leave it empty.' : /name/.test(String((err as Error).message)) ? 'Enter a client name of 2 to 120 characters.' : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
      <Field id="c-name" text="Company or organisation"><input id="c-name" className={input} required minLength={2} maxLength={120} value={c.name} onChange={set('name')} /></Field>
      <Field id="c-industry" text="Industry"><input id="c-industry" className={input} maxLength={80} value={c.industry} onChange={set('industry')} placeholder="e.g. Food & beverage" /></Field>
      <Field id="c-contact" text="Contact name"><input id="c-contact" className={input} maxLength={120} value={c.contactName} onChange={set('contactName')} /></Field>
      <Field id="c-email" text="Contact email"><input id="c-email" type="email" className={input} value={c.contactEmail} onChange={set('contactEmail')} /></Field>
      <div className="md:col-span-2">
        <Field id="c-notes" text="Internal notes" hint="Only admins see these."><textarea id="c-notes" className={`${input} min-h-20`} maxLength={2000} value={c.notes} onChange={set('notes')} /></Field>
      </div>
      {initial && <div className="md:col-span-2"><Toggle checked={c.isActive} onChange={(v) => setC({ ...c, isActive: v })} title="Active client" /></div>}
      <div className="md:col-span-2"><ErrorNote>{error}</ErrorNote></div>
      <div className="flex gap-2 md:col-span-2">
        <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : initial ? 'Save client' : 'Add client'}</button>
        {onCancel && <button type="button" className={ghost} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function ClientsPage() {
  const clients = useLoad(listClients, []);
  const projects = useLoad(listProjects, []);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <Header title="Clients & research projects" subtitle="Companies you run research for, and who may see their results in the client portal.">
        {!adding && <button type="button" className={primary} onClick={() => setAdding(true)}><Plus size={18} /> Add client</button>}
      </Header>
      {adding && (
        <Panel title="New client">
          <ClientForm onSaved={(id) => navigate(`/admin/clients/${id}`)} onCancel={() => setAdding(false)} />
        </Panel>
      )}
      {clients.error && <Retry error={clients.error} onRetry={clients.reload} />}
      {!clients.data && !clients.error && <Loading what="clients" />}
      {clients.data && !clients.data.length && !adding && <EmptyState title="No clients yet">Add the company you are running research for. You can then create projects for it and give its team read-only portal access.</EmptyState>}
      {clients.data && clients.data.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2">
          {clients.data.map((c) => {
            const mine = (projects.data ?? []).filter((p) => p.clientId === c.id);
            return (
              <li key={c.id}>
                <Link to={`/admin/clients/${c.id}`} className="block h-full rounded-2xl border border-stone-200 bg-white p-4 hover:border-teal-700">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-cocoa">{c.name}</p>
                    {!c.isActive && <Pill>Inactive</Pill>}
                  </div>
                  <p className="text-sm text-stone-600">{c.industry || 'Industry not set'}{c.contactName ? ` · ${c.contactName}` : ''}</p>
                  <p className="mt-2 text-sm text-stone-700">
                    {mine.length} {mine.length === 1 ? 'project' : 'projects'} · {mine.filter((p) => p.status === 'active').length} active · {formatCount(mine.reduce((s, p) => s + p.responses, 0))} responses
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ClientDetailPage() {
  const { id = '' } = useParams();
  const clients = useLoad(listClients, []);
  const projects = useLoad(listProjects, []);
  const access = useLoad(() => listClientAccess(id), [id]);
  const [email, setEmail] = useState('');
  const [accessError, setAccessError] = useState('');
  const [editing, setEditing] = useState(false);
  const client = clients.data?.find((c) => c.id === id);
  const mine = (projects.data ?? []).filter((p) => p.clientId === id);

  async function grant(e: FormEvent) {
    e.preventDefault();
    setAccessError('');
    try {
      await grantClientAccess(id, email);
      setEmail('');
      access.reload();
    } catch (err) {
      setAccessError(friendlyError(err));
    }
  }

  if (clients.error) return <Retry error={clients.error} onRetry={clients.reload} />;
  if (!clients.data) return <Loading what="client" />;
  if (!client) return <EmptyState title="Client not found"><Link to="/admin/clients" className="font-semibold text-teal-800">Back to clients</Link></EmptyState>;

  return (
    <div className="space-y-5">
      <Link to="/admin/clients" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa"><ArrowLeft size={16} /> Clients</Link>
      <Header title={client.name} subtitle={[client.industry, client.contactName, client.contactEmail].filter(Boolean).join(' · ') || undefined}>
        {!editing && <button type="button" className={ghost} onClick={() => setEditing(true)}>Edit client</button>}
        <Link to={`/admin/projects/new?client=${client.id}`} className={primary}><Plus size={18} /> New project</Link>
      </Header>
      {editing && (
        <Panel title="Edit client">
          <ClientForm initial={client} onSaved={() => { setEditing(false); clients.reload(); }} onCancel={() => setEditing(false)} />
        </Panel>
      )}

      <Panel title="Projects">
        {mine.length ? <ul className="divide-y divide-stone-100">{mine.map((p) => <ProjectRow key={p.id} p={p} />)}</ul> : <p className="text-sm text-stone-500">No projects for this client yet.</p>}
      </Panel>

      <Panel title="Client portal access" hint="People listed here can sign in at /client and see this client's launched projects, live response counts, results and reports. Nothing else.">
        {access.error && <Retry error={access.error} onRetry={access.reload} />}
        {access.data && (
          <ul className="mb-3 divide-y divide-stone-100">
            {access.data.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <span className="truncate">{a.email}</span>
                <button type="button" className={`${small} text-red-700`} onClick={() => void revokeClientAccess(a.id).then(access.reload, (e) => setAccessError(friendlyError(e)))}><X size={15} /> Remove</button>
              </li>
            ))}
            {!access.data.length && <li className="py-2 text-sm text-stone-500">No one has portal access yet.</li>}
          </ul>
        )}
        <form onSubmit={grant} className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="grant-email" className="sr-only">Email of an existing account</label>
          <input id="grant-email" type="email" required className={input} placeholder="Email of an existing KyaBolte account" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" className={`${primary} shrink-0`}><UserPlus size={18} /> Give access</button>
        </form>
        <p className="mt-1 text-xs text-stone-500">The person must already have signed up with this email. Access is read-only.</p>
        <div className="mt-2"><ErrorNote>{accessError}</ErrorNote></div>
      </Panel>
    </div>
  );
}

// ----------------------------------------------------------------- project

const NEXT_STATUS: Record<ProjectStatus, { to: ProjectStatus; text: string; tone: string; confirm?: string }[]> = {
  draft: [{ to: 'active', text: 'Launch', tone: primary }],
  active: [
    { to: 'paused', text: 'Pause', tone: ghost },
    { to: 'completed', text: 'End and mark completed', tone: ghost, confirm: 'Stop collecting responses and mark this project completed?' },
  ],
  paused: [
    { to: 'active', text: 'Resume', tone: primary },
    { to: 'completed', text: 'Mark completed', tone: ghost, confirm: 'Stop collecting responses and mark this project completed?' },
  ],
  completed: [{ to: 'active', text: 'Reopen', tone: ghost, confirm: 'Start collecting responses again?' }],
  report_generated: [],
};

type ProjectDraft = Omit<ResearchProject, 'id' | 'clientName' | 'createdAt'> & { id?: string };
const blankProject = (clientId: string): ProjectDraft => ({
  clientId,
  title: '',
  industry: '',
  objective: '',
  targetAudience: '',
  geography: '',
  startAt: null,
  endAt: null,
  responseTarget: 0,
  status: 'draft',
});

function ProjectForm({ initial, clients, onSaved, onCancel }: { initial: ProjectDraft; clients: BusinessClient[]; onSaved: (id: string) => void; onCancel?: () => void }) {
  const [p, setP] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ProjectDraft) => (e: { target: { value: string } }) => setP({ ...p, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (p.startAt && p.endAt && p.endAt <= p.startAt) return setError('The end must be after the start.');
    setBusy(true);
    setError('');
    try {
      onSaved(await saveProject(p));
    } catch (err) {
      const m = String((err as Error).message);
      setError(/title/.test(m) ? 'Enter a title of 3 to 160 characters.' : /research_dates_ordered/.test(m) ? 'The end must be after the start.' : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
      <Field id="p-client" text="Client">
        <select id="p-client" className={input} required value={p.clientId} onChange={set('clientId')} disabled={!!p.id}>
          <option value="">Choose a client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field id="p-title" text="Project title"><input id="p-title" className={input} required minLength={3} maxLength={160} value={p.title} onChange={set('title')} placeholder="e.g. Snack preferences in metro cities" /></Field>
      <Field id="p-industry" text="Industry"><input id="p-industry" className={input} maxLength={80} value={p.industry} onChange={set('industry')} /></Field>
      <Field id="p-target" text="Response target" hint="0 for no target.">
        <input id="p-target" type="number" min={0} max={10000000} className={input} value={p.responseTarget} onChange={(e) => setP({ ...p, responseTarget: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
      </Field>
      <div className="md:col-span-2"><Field id="p-objective" text="Research objective" hint="What the client wants to learn. Appears in the report."><textarea id="p-objective" className={`${input} min-h-24`} maxLength={2000} value={p.objective} onChange={set('objective')} /></Field></div>
      <Field id="p-audience" text="Target audience" hint="The brief. Respondents are not verified against it."><textarea id="p-audience" className={`${input} min-h-20`} maxLength={1000} value={p.targetAudience} onChange={set('targetAudience')} /></Field>
      <Field id="p-geo" text="Geography" hint="The brief, e.g. “Pan-India” or “Mumbai and Pune”."><textarea id="p-geo" className={`${input} min-h-20`} maxLength={300} value={p.geography} onChange={set('geography')} /></Field>
      <Field id="p-start" text="Starts" hint="Leave empty to start when launched."><input id="p-start" type="datetime-local" className={input} value={toLocalInput(p.startAt)} onChange={(e) => setP({ ...p, startAt: fromLocalInput(e.target.value) })} /></Field>
      <Field id="p-end" text="Ends" hint="Collection stops automatically at this time."><input id="p-end" type="datetime-local" className={input} value={toLocalInput(p.endAt)} onChange={(e) => setP({ ...p, endAt: fromLocalInput(e.target.value) })} /></Field>
      <div className="md:col-span-2"><ErrorNote>{error}</ErrorNote></div>
      <div className="flex gap-2 md:col-span-2">
        <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : p.id ? 'Save details' : 'Create project'}</button>
        {onCancel && <button type="button" className={ghost} onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

export function ProjectPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isNew = id === 'new';
  const clients = useLoad(listClients, []);
  const project = useLoad(() => (isNew ? Promise.resolve(null) : getProject(id)), [id]);
  const surveys = useLoad(() => (isNew ? Promise.resolve([]) : listSurveys(id)), [id]);
  const results = useLoad(() => (isNew ? Promise.resolve(null) : fetchProjectResults(id)), [id]);
  const reports = useLoad(() => (isNew ? Promise.resolve([]) : listReports(id)), [id]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const p = project.data;

  // Response counts move while a project collects.
  useEffect(() => {
    if (p?.status !== 'active') return;
    const t = window.setInterval(() => document.visibilityState === 'visible' && results.reload(), 30000);
    return () => window.clearInterval(t);
  }, [p?.status, results.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError('');
    try {
      await fn();
      after?.();
      project.reload();
      results.reload();
      reports.reload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  if (isNew) {
    return (
      <div className="space-y-5">
        <Link to="/admin/studio" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa"><ArrowLeft size={16} /> Studio</Link>
        <Header title="New research project" />
        {clients.data && !clients.data.length ? (
          <EmptyState title="Add a client first">Every project belongs to a client. <Link to="/admin/clients" className="font-semibold text-teal-800">Add a client</Link></EmptyState>
        ) : clients.data ? (
          <Panel><ProjectForm initial={blankProject(params.get('client') ?? '')} clients={clients.data} onSaved={(nid) => navigate(`/admin/projects/${nid}`, { replace: true })} /></Panel>
        ) : (
          <Loading what="clients" />
        )}
      </div>
    );
  }

  if (project.error) return <Retry error={project.error} onRetry={project.reload} />;
  if (!project.data && project.loading) return <Loading what="project" />;
  if (!p) return <EmptyState title="Project not found"><Link to="/admin/studio" className="font-semibold text-teal-800">Back to the studio</Link></EmptyState>;

  const hasQuestions = (surveys.data ?? []).some((s) => s.questions.length > 0);

  async function exportRaw() {
    const rows = await exportResponses(id);
    downloadCsv(`${p!.title}-responses.csv`, [
      ['Response', 'Submitted at', 'Survey', 'Question', 'Type', 'Answer', 'Rating', 'Rank'],
      ...rows.map((r) => [r.response, r.submitted_at, r.survey, r.question, r.kind, r.answer, r.rating, r.rank]),
    ]);
  }

  return (
    <div className="space-y-5">
      <Link to="/admin/studio" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa"><ArrowLeft size={16} /> Studio</Link>
      <Header
        title={p.title}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusPill status={p.status} />
            <Link to={`/admin/clients/${p.clientId}`} className="font-medium text-teal-800 hover:underline">{p.clientName}</Link>
            {p.startAt && <span>from {formatDateTime(p.startAt)}</span>}
            {p.endAt && <span>until {formatDateTime(p.endAt)}</span>}
          </span>
        }
      >
        {NEXT_STATUS[p.status].map((n) => (
          <button
            key={n.to}
            type="button"
            className={n.tone}
            disabled={busy || (n.to === 'active' && !hasQuestions)}
            title={n.to === 'active' && !hasQuestions ? 'Add a survey with questions first' : undefined}
            onClick={() => (!n.confirm || window.confirm(n.confirm)) && void run(() => setProjectStatus(p.id, n.to))}
          >
            {n.text}
          </button>
        ))}
        {(p.status === 'completed' || p.status === 'report_generated') && (
          <button type="button" className={primary} disabled={busy || !results.data?.responses} onClick={() => void run(() => generateReport(p.id).then((r) => navigate(`/admin/reports/${r.id}`)))}>
            <FileText size={18} /> {p.status === 'report_generated' ? 'Generate new version' : 'Generate report'}
          </button>
        )}
      </Header>
      <ErrorNote>{error}</ErrorNote>
      {p.status === 'draft' && !hasQuestions && <p className="rounded-xl bg-ink-950 px-4 py-3 text-sm text-cocoa">Next step: add a survey with at least one question, then launch the project.</p>}

      {editing ? (
        <Panel title="Project details">
          <ProjectForm initial={p} clients={clients.data ?? []} onSaved={() => { setEditing(false); project.reload(); results.reload(); }} onCancel={() => setEditing(false)} />
        </Panel>
      ) : (
        <Panel title="Brief" action={<button type="button" className={small} onClick={() => setEditing(true)}>Edit details</button>}>
          <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
            {[
              ['Objective', p.objective],
              ['Target audience', p.targetAudience],
              ['Geography', p.geography],
              ['Industry', p.industry],
              ['Response target', p.responseTarget ? formatCount(p.responseTarget) : 'None'],
            ].map(([k, v]) => (
              <div key={k}><dt className="font-semibold text-stone-600">{k}</dt><dd className="whitespace-pre-line text-cocoa">{v || <span className="text-stone-400">Not set</span>}</dd></div>
            ))}
          </dl>
        </Panel>
      )}

      <Panel title="Surveys" hint="Share a survey's link anywhere. Respondents always see the sponsor label." action={<Link to={`/admin/projects/${p.id}/surveys/new`} className={small}><Plus size={15} /> Add survey</Link>}>
        {surveys.error && <Retry error={surveys.error} onRetry={surveys.reload} />}
        {surveys.data && !surveys.data.length && <p className="text-sm text-stone-500">No surveys yet.</p>}
        <ul className="divide-y divide-stone-100">
          {surveys.data?.map((s) => (
            <li key={s.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-cocoa">{s.title}</p>
                  <p className="text-sm text-stone-600">“{s.sponsorLabel}” · {s.questions.length} questions · {formatCount(s.responses)} responses {s.responses > 0 && <span className="inline-flex items-center gap-1 text-stone-500"><Lock size={12} /> questions locked</span>}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/admin/projects/${p.id}/surveys/${s.id}`} className={small}>Edit</Link>
                  <CopyButton text={surveyLink(s.slug)} />
                  <a href={surveyLink(s.slug)} target="_blank" rel="noopener noreferrer" className={small}><ExternalLink size={15} /> Open</a>
                  {s.responses === 0 && (
                    <button type="button" className={`${small} text-red-700`} onClick={() => window.confirm(`Delete the survey “${s.title}”?`) && void run(() => deleteSurvey(s.id), surveys.reload)}><Trash2 size={15} /> Delete</button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl font-bold">Live results</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={small} disabled={!results.data} onClick={() => results.data && downloadCsv(`${p.title}-results.csv`, resultsCsv(results.data))}><Download size={15} /> Results CSV</button>
          <button type="button" className={small} disabled={!results.data?.responses} onClick={() => void exportRaw().catch((e) => setError(friendlyError(e)))}><Download size={15} /> Anonymised responses CSV</button>
        </div>
      </div>
      {results.error && <Retry error={results.error} onRetry={results.reload} />}
      {results.data ? <ResultsView r={results.data} /> : !results.error && <Loading what="results" />}

      <Panel title="Reports">
        {reports.data && !reports.data.length && <p className="text-sm text-stone-500">{p.status === 'completed' ? 'Generate a report to freeze the results and write the analysis.' : 'Reports can be generated once the project is completed.'}</p>}
        <ul className="divide-y divide-stone-100">
          {reports.data?.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <Link to={`/admin/reports/${r.id}`} className="font-semibold text-teal-800 hover:underline">v{r.version} · {r.title}</Link>
              <span className="text-stone-500">{formatDateTime(r.generatedAt)}</span>
            </li>
          ))}
        </ul>
      </Panel>

      {p.status === 'draft' && !results.data?.responses && (
        <button type="button" className={`${small} text-red-700`} disabled={busy} onClick={() => window.confirm(`Delete the project “${p.title}” and its surveys?`) && void run(() => deleteProject(p.id), () => navigate('/admin/studio'))}>
          <Trash2 size={15} /> Delete draft project
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------ survey builder

const KINDS: QuestionKind[] = ['yes_no', 'single_choice', 'multi_choice', 'rating', 'preference'];
const newQuestion = (kind: QuestionKind): SurveyQuestionInput => ({
  kind,
  prompt: '',
  options: kind === 'single_choice' || kind === 'multi_choice' || kind === 'preference' ? [{ text: '' }, { text: '' }] : [],
  ratingMax: 5,
  required: true,
  isSegment: false,
});

export function SurveyBuilderPage() {
  const { id = '', surveyId = '' } = useParams();
  const navigate = useNavigate();
  const isNew = surveyId === 'new';
  const project = useLoad(() => getProject(id), [id]);
  const surveys = useLoad(() => listSurveys(id), [id]);
  const existing = useMemo(() => surveys.data?.find((s) => s.id === surveyId), [surveys.data, surveyId]);
  const [title, setTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [sponsor, setSponsor] = useState('');
  const [questions, setQuestions] = useState<SurveyQuestionInput[]>([newQuestion('single_choice')]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = (existing?.responses ?? 0) > 0;

  useEffect(() => {
    if (loaded || !project.data || !surveys.data) return;
    if (existing) {
      setTitle(existing.title);
      setIntro(existing.intro);
      setSponsor(existing.sponsorLabel);
      setQuestions(existing.questions.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) })));
    } else {
      setTitle(project.data.title);
      setSponsor(`Sponsored research by ${project.data.clientName}`.slice(0, 80));
    }
    setLoaded(true);
  }, [project.data, surveys.data, existing, loaded]);

  const update = (i: number, patch: Partial<SurveyQuestionInput>) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : patch.isSegment ? { ...q, isSegment: false } : q)));
  const move = (i: number, d: number) => setQuestions((qs) => {
    const next = [...qs];
    const [q] = next.splice(i, 1);
    next.splice(i + d, 0, q);
    return next;
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    for (const [i, q] of questions.entries()) {
      if (q.prompt.trim().length < 3) return setError(`Question ${i + 1}: write a question of at least 3 characters.`);
      if (['single_choice', 'multi_choice', 'preference'].includes(q.kind)) {
        const texts = q.options.map((o) => o.text.trim().toLowerCase());
        if (texts.length < 2 || texts.some((t) => !t)) return setError(`Question ${i + 1}: add at least two options and fill every option in.`);
        if (new Set(texts).size !== texts.length) return setError(`Question ${i + 1}: options must be different.`);
      }
    }
    setBusy(true);
    try {
      await saveSurvey({ id: isNew ? undefined : surveyId, projectId: id, title, intro, sponsorLabel: sponsor, questions });
      navigate(`/admin/projects/${id}`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  if (project.error || surveys.error) return <Retry error={project.error || surveys.error} onRetry={() => { project.reload(); surveys.reload(); }} />;
  if (!loaded) return <Loading what="survey" />;
  if (!isNew && !existing) return <EmptyState title="Survey not found" />;

  return (
    <form onSubmit={submit} className="space-y-5">
      <Link to={`/admin/projects/${id}`} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa"><ArrowLeft size={16} /> {project.data?.title}</Link>
      <Header title={isNew ? 'New survey' : 'Edit survey'} subtitle="Up to 20 questions. Answers are checked by the database when submitted." />
      {locked && <p className="flex items-center gap-2 rounded-xl bg-ink-950 px-4 py-3 text-sm text-cocoa"><Lock size={16} /> This survey has responses, so its questions are locked. You can still change the title, introduction and sponsor label.</p>}

      <Panel title="Survey">
        <div className="grid gap-4 md:grid-cols-2">
          <Field id="s-title" text="Title"><input id="s-title" className={input} required minLength={3} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field id="s-sponsor" text="Sponsor label" hint="Shown at the top of the survey. Required, 2 to 80 characters."><input id="s-sponsor" className={input} required minLength={2} maxLength={80} value={sponsor} onChange={(e) => setSponsor(e.target.value)} /></Field>
          <div className="md:col-span-2"><Field id="s-intro" text="Introduction" hint="Optional. What the survey is about and roughly how long it takes."><textarea id="s-intro" className={`${input} min-h-20`} maxLength={1000} value={intro} onChange={(e) => setIntro(e.target.value)} /></Field></div>
        </div>
      </Panel>

      <fieldset disabled={locked} className="space-y-4">
        {questions.map((q, i) => (
          <Panel
            key={i}
            title={`Question ${i + 1}`}
            action={
              !locked && (
                <div className="flex gap-1">
                  <button type="button" className={small} disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={15} /></button>
                  <button type="button" className={small} disabled={i === questions.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={15} /></button>
                  <button type="button" className={`${small} text-red-700`} disabled={questions.length === 1} onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))} aria-label="Remove question"><Trash2 size={15} /></button>
                </div>
              )
            }
          >
            <div className="grid gap-4 md:grid-cols-[1fr_240px]">
              <Field id={`q-${i}-prompt`} text="Question"><input id={`q-${i}-prompt`} className={input} maxLength={300} value={q.prompt} onChange={(e) => update(i, { prompt: e.target.value })} /></Field>
              <Field id={`q-${i}-kind`} text="Type">
                <select id={`q-${i}-kind`} className={input} value={q.kind} onChange={(e) => {
                  const kind = e.target.value as QuestionKind;
                  const keep = q.options.length >= 2 ? q.options : newQuestion(kind).options;
                  update(i, { kind, options: kind === 'yes_no' || kind === 'rating' ? [] : keep, isSegment: q.isSegment && (kind === 'yes_no' || kind === 'single_choice') });
                }}>
                  {KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                </select>
              </Field>
            </div>
            {(q.kind === 'single_choice' || q.kind === 'multi_choice' || q.kind === 'preference') && (
              <div className="mt-4 space-y-2">
                <p className={label}>{q.kind === 'preference' ? 'Options to rank (2 to 6)' : 'Options (2 to 10)'}</p>
                {q.options.map((o, j) => (
                  <div key={j} className="flex gap-2">
                    <label htmlFor={`q-${i}-o-${j}`} className="sr-only">Option {j + 1}</label>
                    <input id={`q-${i}-o-${j}`} className={input} maxLength={120} value={o.text} placeholder={`Option ${j + 1}`} onChange={(e) => update(i, { options: q.options.map((x, k) => (k === j ? { ...x, text: e.target.value } : x)) })} />
                    <button type="button" className={small} disabled={q.options.length <= 2} onClick={() => update(i, { options: q.options.filter((_, k) => k !== j) })} aria-label={`Remove option ${j + 1}`}><X size={15} /></button>
                  </div>
                ))}
                {q.options.length < (q.kind === 'preference' ? 6 : 10) && <button type="button" className={small} onClick={() => update(i, { options: [...q.options, { text: '' }] })}><Plus size={15} /> Add option</button>}
              </div>
            )}
            {q.kind === 'yes_no' && <p className="mt-3 text-sm text-stone-600">Answers: Yes, No.</p>}
            {q.kind === 'rating' && (
              <div className="mt-4 max-w-xs">
                <Field id={`q-${i}-scale`} text="Scale">
                  <select id={`q-${i}-scale`} className={input} value={q.ratingMax} onChange={(e) => update(i, { ratingMax: Number(e.target.value) === 10 ? 10 : 5 })}>
                    <option value={5}>1 to 5</option>
                    <option value={10}>1 to 10</option>
                  </select>
                </Field>
              </div>
            )}
            <div className="mt-3 border-t border-stone-100 pt-2">
              <Toggle checked={q.required} onChange={(v) => update(i, { required: v })} title="Required" />
              {(q.kind === 'yes_no' || q.kind === 'single_choice') && (
                <Toggle checked={q.isSegment} onChange={(v) => update(i, { isSegment: v })} title="Use for breakdowns" hint="Results of other questions are split by the answer to this one, e.g. region or age band. One per survey. Groups under 30 responses are hidden." />
              )}
            </div>
          </Panel>
        ))}
        {!locked && questions.length < 20 && (
          <div className="flex flex-wrap gap-2">
            {KINDS.map((k) => <button key={k} type="button" className={small} onClick={() => setQuestions((qs) => [...qs, newQuestion(k)])}><Plus size={15} /> {KIND_LABEL[k]}</button>)}
          </div>
        )}
      </fieldset>

      <ErrorNote>{error}</ErrorNote>
      <div className="sticky bottom-20 z-10 flex gap-2 rounded-2xl border border-stone-200 bg-white/95 p-3 backdrop-blur md:bottom-4">
        <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : 'Save survey'}</button>
        <Link to={`/admin/projects/${id}`} className={ghost}>Cancel</Link>
      </div>
    </form>
  );
}
