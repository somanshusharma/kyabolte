import { Bot, ClipboardCheck, PenLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrandMark } from '../components/Shell';
import { formatDay, limitations, methodology, observations, type Report } from '../lib/research';
import { formatCount } from '../lib/util';
import { DailyResponses, QuestionResultView } from './Results';

function Section({ n, title, children, kind = 'observed' }: { n: number; title: string; children: ReactNode; kind?: 'observed' | 'analyst' | 'ai' }) {
  const tag = {
    observed: { icon: ClipboardCheck, text: 'Observed data', cls: 'bg-teal-50 text-teal-800' },
    analyst: { icon: PenLine, text: 'Written by an analyst', cls: 'bg-stone-100 text-stone-700' },
    ai: { icon: Bot, text: 'AI interpretation', cls: 'bg-amber-50 text-amber-900' },
  }[kind];
  const Icon = tag.icon;
  return (
    <section className="break-inside-avoid-page border-t border-stone-200 py-6 first:border-t-0 print:py-4" aria-labelledby={`sec-${n}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={`sec-${n}`} className="font-display text-lg font-bold text-cocoa">
          <span className="mr-2 text-stone-400">{n}.</span>
          {title}
        </h2>
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tag.cls}`}>
          <Icon size={13} aria-hidden /> {tag.text}
        </span>
      </div>
      <div className="space-y-3 text-[15px] leading-relaxed text-stone-800">{children}</div>
    </section>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="text-stone-500">{children}</p>;

/**
 * A research report, built only from the numbers frozen when it was generated.
 * Each section says whether it is observed data, an analyst's writing or an AI interpretation.
 */
export function ReportDocument({ report }: { report: Report }) {
  const r = report.snapshot;
  const p = r.project;
  const obs = observations(r);
  const questions = r.surveys.flatMap((s) => s.questions.map((q) => ({ q, survey: s })));
  const choiceQs = questions.filter(({ q }) => ['yes_no', 'single_choice', 'multi_choice'].includes(q.kind) && !q.isSegment);
  const prefQs = questions.filter(({ q }) => q.kind === 'preference' || q.kind === 'rating');
  const segQ = questions.find(({ q }) => q.isSegment)?.q;
  const withSegments = questions.filter(({ q }) => q.segments?.length);
  const period = r.firstResponseAt && r.lastResponseAt ? `${formatDay(r.firstResponseAt)} – ${formatDay(r.lastResponseAt)}` : 'no responses';

  return (
    <article className="report mx-auto max-w-3xl rounded-2xl border border-stone-200 bg-white px-5 py-6 md:px-10 md:py-10 print:max-w-none print:border-0 print:p-0">
      <header className="mb-4 border-b border-stone-200 pb-6">
        <div className="flex items-center justify-between gap-3">
          <BrandMark />
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">Research report · v{report.version}</span>
        </div>
        <h1 className="mt-5 font-display text-2xl font-bold leading-tight text-cocoa md:text-3xl">{report.title}</h1>
        <p className="mt-2 text-sm text-stone-600">
          {p.client ? <>Prepared for <b className="text-cocoa">{p.client.name}</b> · </> : null}
          {formatCount(r.responses)} responses · {period} · generated {formatDay(report.generatedAt)}
        </p>
        <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
          Every number in this report was computed from stored survey responses when the report was generated. Sections are labelled as observed data, analyst writing or AI interpretation.
        </p>
      </header>

      <Section n={1} title="Executive summary">
        <p>
          This report covers {formatCount(r.responses)} responses to {r.surveys.length === 1 ? `the survey “${r.surveys[0].title}”` : `${r.surveys.length} surveys`}
          {p.client ? ` run for ${p.client.name}` : ''} on KyaBolte, collected {r.firstResponseAt ? `from ${period.replace(' – ', ' to ')}` : 'in this period'}.
        </p>
        {obs.length > 1 && (
          <ul className="list-disc space-y-1 pl-5">
            {obs.slice(1, 4).map((o, i) => <li key={i}>{o.text}</li>)}
          </ul>
        )}
      </Section>

      <Section n={2} title="Research objective" kind="analyst">
        {p.objective ? <p className="whitespace-pre-line">{p.objective}</p> : <Empty>No objective was recorded for this project.</Empty>}
      </Section>

      <Section n={3} title="Survey methodology">
        <p>{methodology(r)}</p>
        <ul className="list-disc space-y-1 pl-5">
          {r.surveys.map((s) => <li key={s.id}>“{s.title}”: {s.questions.length} questions, shown to respondents as “{s.sponsorLabel}”.</li>)}
        </ul>
      </Section>

      <Section n={4} title="Sample size and collection period">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <div><dt className="text-sm text-stone-500">Responses</dt><dd className="font-semibold text-cocoa">{formatCount(r.responses)}{p.responseTarget ? ` of a target of ${formatCount(p.responseTarget)} (${Math.round((r.responses / p.responseTarget) * 100)}%)` : ''}</dd></div>
          <div><dt className="text-sm text-stone-500">Collection period</dt><dd className="font-semibold text-cocoa">{period}</dd></div>
          <div><dt className="text-sm text-stone-500">Planned dates</dt><dd className="font-semibold text-cocoa">{p.startAt ? formatDay(p.startAt) : 'open'} – {p.endAt ? formatDay(p.endAt) : 'open'}</dd></div>
          <div><dt className="text-sm text-stone-500">Margin of error (reference)</dt><dd className="font-semibold text-cocoa">{r.moe95 != null ? `±${r.moe95} percentage points at 95%` : '–'}</dd></div>
        </dl>
        <DailyResponses r={r} />
      </Section>

      <Section n={5} title="Audience coverage">
        <p><span className="text-stone-500">Intended audience (as briefed): </span>{p.targetAudience || 'not specified'}.</p>
        <p><span className="text-stone-500">Intended geography (as briefed): </span>{p.geography || 'not specified'}.</p>
        <p>
          Who actually responded was not verified: respondents were KyaBolte visitors who chose to answer, and no age, gender, income or location was collected
          {segQ ? `, except what respondents chose to answer to “${segQ.prompt}”` : ''}. The intended audience above is the brief, not a description of the sample.
        </p>
      </Section>

      <Section n={6} title="Overall response distribution">
        {questions.length ? (
          <ul className="space-y-1">
            {questions.map(({ q }, i) => (
              <li key={q.id} className="flex justify-between gap-3 border-b border-stone-100 py-1 text-sm">
                <span>Q{i + 1}. {q.prompt}</span>
                <span className="shrink-0 tabular-nums text-stone-600">{formatCount(q.answered)} answered ({r.responses ? Math.round((q.answered / r.responses) * 100) : 0}%)</span>
              </li>
            ))}
          </ul>
        ) : <Empty>No questions.</Empty>}
      </Section>

      <Section n={7} title="Option-wise percentages">
        {questions.length ? questions.map(({ q }, i) => <QuestionResultView key={q.id} q={{ ...q, segments: null }} index={i} minSegment={r.minSegment} />) : <Empty>No questions.</Empty>}
      </Section>

      <Section n={8} title="Time-based trends">
        {choiceQs.some(({ q }) => q.daily.length > 1) ? (
          choiceQs.filter(({ q }) => q.daily.length > 1).map(({ q }) => (
            <div key={q.id} className="overflow-x-auto">
              <p className="mb-1 font-semibold text-cocoa">{q.prompt}</p>
              <table className="w-full min-w-[420px] text-sm">
                <thead><tr className="text-left text-stone-600"><th scope="col" className="py-1 pr-3 font-semibold">Day</th>{q.options.map((o) => <th key={o.id} scope="col" className="py-1 pr-2 text-right font-semibold">{o.text}</th>)}</tr></thead>
                <tbody>
                  {q.daily.map((d) => {
                    const total = Object.values(d.counts).reduce((s, n) => s + n, 0);
                    return (
                      <tr key={d.day} className="border-t border-stone-100">
                        <th scope="row" className="py-1 pr-3 text-left font-medium">{formatDay(d.day)}</th>
                        {q.options.map((o) => <td key={o.id} className="py-1 pr-2 text-right tabular-nums">{total ? `${(((d.counts[o.id] ?? 0) / total) * 100).toFixed(1)}%` : '–'}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-stone-500">Share of that day's answers. Days with few responses swing more.</p>
            </div>
          ))
        ) : (
          <Empty>Responses came in on a single day, so there is no trend over time to report.</Empty>
        )}
      </Section>

      <Section n={9} title="Category and geography breakdown">
        {withSegments.length && segQ ? (
          <>
            <p>Breakdowns use respondents' own answer to “{segQ.prompt}”. Groups with fewer than {r.minSegment} responses are not shown because their percentages would be unreliable.</p>
            {withSegments.map(({ q }) => <QuestionResultView key={q.id} q={{ ...q, options: q.options }} index={questions.findIndex((x) => x.q.id === q.id)} minSegment={r.minSegment} />)}
          </>
        ) : (
          <Empty>This survey had no breakdown question, so no category or geography breakdown is reported. KyaBolte does not infer location or demographics.</Empty>
        )}
      </Section>

      <Section n={10} title="Key findings">
        <ul className="list-disc space-y-1.5 pl-5">
          {obs.map((o, i) => <li key={i}>{o.text}</li>)}
        </ul>
        {report.analystNotes && (
          <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-stone-600"><PenLine size={13} aria-hidden /> Analyst notes</p>
            <p className="whitespace-pre-line">{report.analystNotes}</p>
          </div>
        )}
      </Section>

      <Section n={11} title="Consumer preference insights">
        {prefQs.length ? (
          prefQs.map(({ q }) => {
            if (q.kind === 'rating') {
              const top = q.distribution.filter((d) => d.value >= (q.ratingMax ?? 5) - 1).reduce((s, d) => s + d.count, 0);
              return <p key={q.id}>“{q.prompt}”: average {q.average ?? '–'} out of {q.ratingMax}; {q.answered ? ((top / q.answered) * 100).toFixed(1) : 0}% chose one of the top two ratings.</p>;
            }
            const order = [...q.options].sort((a, b) => (a.avgRank ?? 99) - (b.avgRank ?? 99));
            return <p key={q.id}>“{q.prompt}”: by average rank, the order of preference was {order.map((o) => `${o.text} (${o.avgRank ?? '–'})`).join(', ')}.</p>;
          })
        ) : (
          <Empty>This study had no rating or preference-ranking questions. See key findings for the choice questions.</Empty>
        )}
      </Section>

      <Section n={12} title="AI-generated summary" kind="ai">
        {report.aiSummary ? (
          <>
            <div className="whitespace-pre-line rounded-xl border border-amber-200 bg-amber-50/50 p-4">{report.aiSummary}</div>
            <p className="text-xs text-stone-500">
              Written by an AI model{report.aiModel ? ` (${report.aiModel})` : ''}{report.aiGeneratedAt ? ` on ${formatDay(report.aiGeneratedAt)}` : ''} from the numbers in this report only. It is an interpretation, not additional data; where it differs from the observed sections, the observed sections are correct.
            </p>
          </>
        ) : (
          <Empty>No AI summary was generated for this report.</Empty>
        )}
      </Section>

      <Section n={13} title="Limitations and sample bias">
        <ul className="list-disc space-y-1.5 pl-5">
          {limitations(r).map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      </Section>

      <Section n={14} title="Conclusion" kind="analyst">
        {report.conclusion ? <p className="whitespace-pre-line">{report.conclusion}</p> : <Empty>No conclusion has been written for this report.</Empty>}
      </Section>

      <footer className="mt-4 border-t border-stone-200 pt-4 text-xs text-stone-500">
        Sponsored research on KyaBolte is kept separate from public polls and does not change their results. Report {report.id.slice(0, 8)} · version {report.version}.
      </footer>
    </article>
  );
}
