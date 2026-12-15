import { ArrowLeft, Download, LogOut, Printer } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Route, Routes, useParams } from 'react-router-dom';
import { EmptyState, ErrorNote, Loading, Panel, Retry, input, label, primary, small, useLoad } from '../admin/ui';
import { BrandMark } from '../components/Shell';
import { useAuth } from '../lib/auth';
import { downloadCsv, fetchClientProjects, fetchClientReport, fetchClientResults, fetchSharedReport, formatDay, resultsCsv, STATUS_LABEL, type Report } from '../lib/research';
import { formatCount, friendlyError } from '../lib/util';
import { ReportDocument } from '../research/ReportDocument';
import { ResultsView } from '../research/Results';

function Frame({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="min-h-dvh bg-ink-900 text-cocoa print:bg-white">
      <header className="border-b border-ink-600 bg-white/80 print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <BrandMark />
          <div className="flex items-center gap-2">{right}</div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 pb-16 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}

function ReportActions({ report }: { report: Report }) {
  return (
    <div className="mx-auto mb-4 flex max-w-3xl flex-wrap justify-end gap-2 print:hidden">
      <button type="button" className={small} onClick={() => window.print()}><Printer size={15} /> Save as PDF</button>
      <button type="button" className={small} onClick={() => downloadCsv(`${report.title}-v${report.version}.csv`, resultsCsv(report.snapshot))}><Download size={15} /> CSV</button>
    </div>
  );
}

/** A report opened from a share link. Read-only; the link stops working when it expires or is revoked. */
export function SharedReportPage() {
  const { token = '' } = useParams();
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    fetchSharedReport(token).then(setReport, (e) => {
      setError(friendlyError(e));
      setReport(null);
    });
  }, [token]);
  useEffect(() => {
    if (report) document.title = report.title;
  }, [report]);

  return (
    <Frame>
      {report === undefined && <Loading what="report" />}
      {report === null && <EmptyState title="This report link is not available">{error || 'It may have expired or been revoked. Ask the person who shared it for a new link.'}</EmptyState>}
      {report && (
        <>
          <ReportActions report={report} />
          <ReportDocument report={report} />
        </>
      )}
    </Frame>
  );
}

// ------------------------------------------------------------ client portal

function ClientSignIn() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError(/invalid login/i.test((err as Error).message) ? 'Incorrect email or password.' : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto max-w-sm py-8">
      <h1 className="font-display text-2xl font-bold">Client portal</h1>
      <p className="mt-1 text-stone-600">Sign in with the account your KyaBolte contact gave access to.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div><label htmlFor="cp-email" className={label}>Email</label><input id="cp-email" className={input} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label htmlFor="cp-pass" className={label}>Password</label><input id="cp-pass" className={input} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" className={`${primary} w-full`} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}

function PortalHome() {
  const { data, error, reload } = useLoad(fetchClientProjects, []);
  if (error) return <Retry error={error} onRetry={reload} />;
  if (!data) return <Loading what="your projects" />;
  if (!data.length) return <EmptyState title="No projects to show">This account has no client access yet, or none of your projects has launched. Contact your KyaBolte team.</EmptyState>;
  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold">Your research projects</h1>
      <ul className="grid gap-3 md:grid-cols-2">
        {data.map((p) => {
          const progress = p.responseTarget ? Math.min(100, (p.responses / p.responseTarget) * 100) : null;
          return (
            <li key={p.id} className="rounded-2xl border border-stone-200 bg-white p-4">
              <p className="text-sm text-stone-500">{p.client} · {STATUS_LABEL[p.status]}{p.accepting ? ' · collecting now' : ''}</p>
              <Link to={`/client/projects/${p.id}`} className="mt-0.5 block text-lg font-semibold hover:underline">{p.title}</Link>
              <p className="mt-1 text-sm text-stone-700"><b>{formatCount(p.responses)}</b> responses{p.responseTarget ? ` of ${formatCount(p.responseTarget)}` : ''}{p.endAt ? ` · ends ${formatDay(p.endAt)}` : ''}</p>
              {progress != null && <div className="mt-2 h-1.5 rounded-full bg-stone-100"><div className="h-1.5 rounded-full bg-teal-700" style={{ width: `${progress}%` }} /></div>}
              {p.reports.length > 0 && (
                <ul className="mt-3 space-y-1 border-t border-stone-100 pt-2 text-sm">
                  {p.reports.map((r) => <li key={r.id}><Link to={`/client/reports/${r.id}`} className="font-semibold text-teal-800 hover:underline">Report v{r.version}: {r.title}</Link></li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PortalProject() {
  const { id = '' } = useParams();
  const { data, error, reload } = useLoad(() => fetchClientResults(id), [id]);
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && reload(), 60000);
    return () => window.clearInterval(t);
  }, [reload]);
  return (
    <div className="space-y-5">
      <Link to="/client" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa"><ArrowLeft size={16} /> All projects</Link>
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="results" />}
      {data && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-sm text-stone-500">{data.project.client?.name}</p>
              <h1 className="font-display text-2xl font-bold">{data.project.title}</h1>
            </div>
            <button type="button" className={small} onClick={() => downloadCsv(`${data.project.title}-results.csv`, resultsCsv(data))}><Download size={15} /> Results CSV</button>
          </div>
          {data.project.accepting && <Panel><p className="text-sm text-stone-700">Responses are still coming in. These numbers update every minute and may change before the project ends.</p></Panel>}
          <ResultsView r={data} />
        </>
      )}
    </div>
  );
}

function PortalReport() {
  const { id = '' } = useParams();
  const { data, error, reload } = useLoad(() => fetchClientReport(id), [id]);
  return (
    <div>
      <Link to="/client" className="mb-3 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa print:hidden"><ArrowLeft size={16} /> All projects</Link>
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="report" />}
      {data && (
        <>
          <ReportActions report={data} />
          <ReportDocument report={data} />
        </>
      )}
    </div>
  );
}

/** Read-only portal for business clients: their own projects only, never platform analytics. */
export function ClientPortal() {
  const { user, ready, logout } = useAuth();
  const signedIn = !!user && !user.isAnonymous;
  return (
    <Frame right={signedIn ? <button type="button" className={small} onClick={() => void logout()}><LogOut size={15} /> Sign out</button> : undefined}>
      {!ready ? <Loading what="portal" /> : !signedIn ? <ClientSignIn /> : (
        <Routes>
          <Route index element={<PortalHome />} />
          <Route path="projects/:id" element={<PortalProject />} />
          <Route path="reports/:id" element={<PortalReport />} />
          <Route path="*" element={<PortalHome />} />
        </Routes>
      )}
    </Frame>
  );
}
