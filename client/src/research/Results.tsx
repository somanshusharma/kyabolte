import { EyeOff } from 'lucide-react';
import { BarList, ColumnChart, TableView } from '../admin/charts';
import { Panel, StatTile } from '../admin/ui';
import { formatDay, KIND_LABEL, STATUS_LABEL, type ProjectResults, type QuestionResult } from '../lib/research';
import { formatCount } from '../lib/util';

const pct = (v: number) => `${v.toFixed(1)}%`;
const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Response counts, target progress and precision. */
export function ProgressSummary({ r }: { r: ProjectResults }) {
  const target = r.project.responseTarget;
  const progress = target ? Math.min(100, (r.responses / target) * 100) : null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile live={r.project.accepting} label="Responses" value={r.responses} hint={target ? `target ${formatCount(target)}` : 'no target set'} />
        <StatTile label="Status" value={STATUS_LABEL[r.project.status]} hint={r.project.accepting ? 'collecting responses now' : 'not collecting'} />
        <StatTile label="Margin of error" value={r.moe95 != null ? `±${r.moe95} pts` : '–'} hint="95%, if it were a random sample" />
        <StatTile label="Collected" value={r.firstResponseAt ? formatDay(r.firstResponseAt) : '–'} hint={r.lastResponseAt ? `latest ${formatDay(r.lastResponseAt)}` : 'no responses yet'} />
      </div>
      {progress != null && (
        <div>
          <div className="flex justify-between text-sm text-stone-600"><span>Progress to target</span><b className="text-cocoa tabular-nums">{progress.toFixed(0)}%</b></div>
          <div className="mt-1 h-2.5 rounded-full bg-stone-100"><div className="h-2.5 rounded-full bg-teal-700" style={{ width: `${progress}%` }} /></div>
        </div>
      )}
    </div>
  );
}

export function DailyResponses({ r }: { r: ProjectResults }) {
  if (!r.daily.length) return <p className="text-sm text-stone-500">No responses yet.</p>;
  return (
    <>
      <ColumnChart labels={r.daily.map((d) => day(d.day))} values={r.daily.map((d) => d.n)} unit={['response', 'responses']} ariaLabel="Responses per day" />
      <TableView caption="Responses per day" columns={['Day', 'Responses']} rows={r.daily.map((d) => [day(d.day), d.n])} />
    </>
  );
}

/** The result of one question, with its segment breakdown when there is one. */
export function QuestionResultView({ q, index, minSegment }: { q: QuestionResult; index: number; minSegment: number }) {
  return (
    <div className="break-inside-avoid">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Question {index + 1} · {KIND_LABEL[q.kind]}{q.isSegment ? ' · used for breakdowns' : ''}</p>
      <p className="mt-0.5 font-semibold text-cocoa">{q.prompt}</p>
      <p className="mb-3 text-sm text-stone-500">
        {formatCount(q.answered)} answered{q.kind === 'multi_choice' ? ' · respondents could choose more than one, so shares can add up to more than 100%' : ''}
      </p>
      {q.answered === 0 ? (
        <p className="text-sm text-stone-500">No answers yet.</p>
      ) : q.kind === 'rating' ? (
        <>
          <p className="mb-2 text-sm text-stone-700">Average <b className="text-cocoa">{q.average}</b> out of {q.ratingMax}</p>
          <BarList format={(v) => `${pct(q.answered ? (v / q.answered) * 100 : 0)} · ${formatCount(v)}`} items={[...q.distribution].reverse().map((d) => ({ key: String(d.value), label: `${d.value} ${d.value === 1 ? 'star' : 'stars'}`, value: d.count }))} />
        </>
      ) : q.kind === 'preference' ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-stone-600">
              <th scope="col" className="py-1.5 pr-3 font-semibold">Option</th>
              <th scope="col" className="py-1.5 pr-3 text-right font-semibold">Ranked first</th>
              <th scope="col" className="py-1.5 text-right font-semibold">Average rank</th>
            </tr>
          </thead>
          <tbody>
            {[...q.options].sort((a, b) => (a.avgRank ?? 99) - (b.avgRank ?? 99)).map((o) => (
              <tr key={o.id} className="border-t border-stone-100">
                <td className="py-1.5 pr-3">{o.text}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{pct(o.pct)} <span className="text-stone-500">({formatCount(o.firstChoice ?? 0)})</span></td>
                <td className="py-1.5 text-right tabular-nums">{o.avgRank ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <BarList max={100} format={(v) => pct(v)} items={q.options.map((o) => ({ key: o.id, label: `${o.text} (${formatCount(o.count ?? 0)})`, value: o.pct }))} />
      )}
      {q.segments && q.segments.length > 0 && q.answered > 0 && <SegmentTable q={q} minSegment={minSegment} />}
    </div>
  );
}

function SegmentTable({ q, minSegment }: { q: QuestionResult; minSegment: number }) {
  const segs = q.segments ?? [];
  return (
    <div className="mt-3 overflow-x-auto">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Breakdown by answer to the breakdown question</p>
      <table className="w-full min-w-[420px] text-sm">
        <thead>
          <tr className="text-left text-stone-600">
            <th scope="col" className="py-1.5 pr-3 font-semibold">Group</th>
            <th scope="col" className="py-1.5 pr-3 text-right font-semibold">n</th>
            {q.kind === 'rating' ? <th scope="col" className="py-1.5 text-right font-semibold">Average</th> : q.options.map((o) => <th key={o.id} scope="col" className="py-1.5 pr-2 text-right font-semibold">{o.text}</th>)}
          </tr>
        </thead>
        <tbody>
          {segs.map((g) => (
            <tr key={g.id} className="border-t border-stone-100">
              <th scope="row" className="py-1.5 pr-3 text-left font-medium">{g.text}</th>
              <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(g.n)}</td>
              {g.suppressed ? (
                <td colSpan={q.kind === 'rating' ? 1 : q.options.length} className="py-1.5 text-right text-stone-500">
                  <span className="inline-flex items-center gap-1"><EyeOff size={13} aria-hidden /> Under {minSegment} responses, not shown</span>
                </td>
              ) : q.kind === 'rating' ? (
                <td className="py-1.5 text-right tabular-nums">{g.average ?? '–'}</td>
              ) : (
                q.options.map((o) => <td key={o.id} className="py-1.5 pr-2 text-right tabular-nums">{pct(g.options?.find((x) => x.id === o.id)?.pct ?? 0)}</td>)
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Everything for live results screens: progress, daily responses and each question. */
export function ResultsView({ r }: { r: ProjectResults }) {
  return (
    <div className="space-y-5">
      <ProgressSummary r={r} />
      <Panel title="Responses per day" hint="Indian time.">
        <DailyResponses r={r} />
      </Panel>
      {r.surveys.map((s) => (
        <Panel key={s.id} title={s.title} hint={`${formatCount(s.responses)} responses · shown to respondents as “${s.sponsorLabel}”`}>
          <div className="space-y-6">
            {s.questions.map((q, i) => <QuestionResultView key={q.id} q={q} index={i} minSegment={r.minSegment} />)}
            {!s.questions.length && <p className="text-sm text-stone-500">This survey has no questions yet.</p>}
          </div>
        </Panel>
      ))}
    </div>
  );
}

