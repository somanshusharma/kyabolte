import { ArrowLeft, Bot, Download, Link2, Link2Off, Printer, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  downloadCsv,
  getReport,
  listReports,
  reportLink,
  requestAiSummary,
  resultsCsv,
  revokeReportShare,
  saveReportText,
  shareReport,
} from '../../lib/research';
import { copyText } from '../../lib/share';
import { formatCount, formatDateTime, friendlyError } from '../../lib/util';
import { ReportDocument } from '../../research/ReportDocument';
import { EmptyState, ErrorNote, Header, Loading, Panel, Pill, Retry, ghost, input, label, primary, small, useLoad } from '../ui';

export function ReportsPage() {
  const { data, error, reload } = useLoad(() => listReports(), []);
  return (
    <div className="space-y-5">
      <Header title="Reports" subtitle="Generated from completed research projects. Numbers are frozen when a report is generated." />
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="reports" />}
      {data && !data.length && (
        <EmptyState title="No reports yet">
          When a research project is completed, open it in <Link to="/admin/studio" className="font-semibold text-teal-800">Business Insights Studio</Link> and choose Generate report.
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <Panel>
          <ul className="divide-y divide-stone-100">
            {data.map((r) => {
              const shared = r.shareToken && r.shareExpiresAt && Date.parse(r.shareExpiresAt) > Date.now();
              return (
                <li key={r.id} className="py-3">
                  <Link to={`/admin/reports/${r.id}`} className="block rounded-lg hover:bg-stone-50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-cocoa">{r.title}</p>
                        <p className="text-sm text-stone-600">{r.clientName} · {r.projectTitle} · v{r.version} · {formatCount(r.responses)} responses · {formatDateTime(r.generatedAt)}</p>
                      </div>
                      <div className="flex gap-1.5">
                        {r.aiSummary && <Pill tone="amber">AI summary</Pill>}
                        {shared ? <Pill tone="green">Shared link</Pill> : <Pill>Private</Pill>}
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}

export function ReportPage() {
  const { id = '' } = useParams();
  const { data: report, error, reload, setData } = useLoad(() => getReport(id), [id]);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [conclusion, setConclusion] = useState('');
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!report) return;
    setTitle(report.title);
    setNotes(report.analystNotes);
    setConclusion(report.conclusion);
  }, [report?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(what: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(what);
    setProblem('');
    setMessage('');
    try {
      await fn();
      if (done) setMessage(done);
      reload();
    } catch (err) {
      setProblem(friendlyError(err));
    } finally {
      setBusy('');
    }
  }

  if (error) return <Retry error={error} onRetry={reload} />;
  if (!report) return <Loading what="report" />;

  const dirty = title !== report.title || notes !== report.analystNotes || conclusion !== report.conclusion;
  const shared = report.shareToken && report.shareExpiresAt && Date.parse(report.shareExpiresAt) > Date.now();
  const preview = { ...report, title, analystNotes: notes, conclusion };

  return (
    <div className="space-y-5">
      <div className="space-y-5 print:hidden">
        <Link to={`/admin/projects/${report.projectId}`} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa"><ArrowLeft size={16} /> Project</Link>
        <Header title="Report" subtitle={`Version ${report.version} · generated ${formatDateTime(report.generatedAt)} · ${formatCount(report.snapshot.responses)} responses`}>
          <button type="button" className={small} onClick={() => window.print()}><Printer size={15} /> PDF</button>
          <button type="button" className={small} onClick={() => downloadCsv(`${report.title}-v${report.version}.csv`, resultsCsv(report.snapshot))}><Download size={15} /> CSV</button>
        </Header>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="Written sections" hint="The numbers cannot be edited. These three fields can.">
            <div className="space-y-3">
              <div><label htmlFor="r-title" className={label}>Title</label><input id="r-title" className={input} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div><label htmlFor="r-notes" className={label}>Analyst notes</label><textarea id="r-notes" className={`${input} min-h-28`} maxLength={6000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Context the numbers do not show. Shown under Key findings, labelled as analyst notes." /></div>
              <div><label htmlFor="r-conc" className={label}>Conclusion</label><textarea id="r-conc" className={`${input} min-h-28`} maxLength={4000} value={conclusion} onChange={(e) => setConclusion(e.target.value)} /></div>
              <button type="button" className={primary} disabled={!dirty || !!busy || title.trim().length < 3} onClick={() => void run('save', () => saveReportText(report.id, { title, analystNotes: notes, conclusion }).then(() => setData({ ...report, title, analystNotes: notes, conclusion })), 'Saved.')}>
                <Save size={18} /> {busy === 'save' ? 'Saving…' : 'Save'}
              </button>
            </div>
          </Panel>

          <div className="space-y-5">
            <Panel title="Share link" hint="Anyone with the link can read this report until it expires. Revoke it at any time.">
              {shared ? (
                <div className="space-y-2">
                  <p className="break-all rounded-lg bg-stone-50 p-2 text-sm">{reportLink(report.shareToken!)}</p>
                  <p className="text-sm text-stone-600">Expires {formatDateTime(report.shareExpiresAt!)}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={small} onClick={() => void copyText(reportLink(report.shareToken!)).then(() => setMessage('Link copied.'))}><Link2 size={15} /> Copy link</button>
                    <button type="button" className={`${small} text-red-700`} disabled={!!busy} onClick={() => void run('revoke', () => revokeReportShare(report.id), 'Link revoked. It no longer works.')}><Link2Off size={15} /> Revoke</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label htmlFor="r-days" className={label}>Valid for</label>
                    <select id="r-days" className={input} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                      {[7, 30, 90, 365].map((d) => <option key={d} value={d}>{d} days</option>)}
                    </select>
                  </div>
                  <button type="button" className={ghost} disabled={!!busy} onClick={() => void run('share', () => shareReport(report.id, days), 'Share link created.')}><Link2 size={18} /> Create link</button>
                </div>
              )}
            </Panel>

            <Panel title="AI summary" hint="Optional. A model reads only this report's frozen numbers and writes a short interpretation, shown in its own labelled section.">
              <button type="button" className={ghost} disabled={!!busy} onClick={() => void run('ai', () => requestAiSummary(report.id), 'AI summary written. Read it before sharing.')}>
                <Bot size={18} /> {busy === 'ai' ? 'Writing…' : report.aiSummary ? 'Write it again' : 'Write AI summary'}
              </button>
            </Panel>
          </div>
        </div>
        {message && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{message}</p>}
        <ErrorNote>{problem}</ErrorNote>
        <h2 className="font-display text-xl font-bold">Preview</h2>
      </div>
      <ReportDocument report={preview} />
    </div>
  );
}
