import { Activity, Info, Network, Zap } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { listCategories } from '../lib/admin';
import { fetchTrending, fetchVoteAlerts, type TrendingMode, type VoteAlert } from '../lib/analytics';
import { formatCount } from '../lib/util';
import { fmtDayHour } from './range';
import { EmptyState, Header, Loading, Panel, Pill, Retry, Segmented, useLoad } from './ui';

const MODES: { value: TrendingMode; label: string; hint: string }[] = [
  { value: 'now', label: 'Trending now', hint: 'Ranked by the trending score below.' },
  { value: '15m', label: '15 min', hint: 'Most votes in the last 15 minutes.' },
  { value: '1h', label: '1 hour', hint: 'Most votes in the last hour.' },
  { value: 'today', label: 'Today', hint: 'Most votes since midnight, Indian time.' },
  { value: 'growth', label: 'Fastest growing', hint: 'Biggest rise from the previous hour to the last hour (polls with at least 5 votes in the last hour).' },
  { value: 'category', label: 'By category', hint: 'The top three polls by trending score in each category.' },
];

const ALERT_META: Record<VoteAlert['kind'], { title: string; icon: typeof Zap }> = {
  spike: { title: 'Unusual pace', icon: Zap },
  network: { title: 'Many votes from one network', icon: Network },
  burst: { title: 'Sudden swing in answers', icon: Activity },
};

export function TrendingPage() {
  const [mode, setMode] = useState<TrendingMode>('now');
  const [category, setCategory] = useState('');
  const { data, error, reload } = useLoad(() => fetchTrending(mode, category || null), [mode, category]);
  const alerts = useLoad(() => fetchVoteAlerts(24), []);
  const cats = useLoad(listCategories, []);
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      reload();
      alerts.reload();
    }, 60000);
    return () => window.clearInterval(t);
  }, [reload, alerts.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    if (mode !== 'category' || !data) return null;
    const m = new Map<string, typeof data>();
    for (const r of data) m.set(r.category, [...(m.get(r.category) ?? []), r]);
    return [...m.entries()];
  }, [data, mode]);

  const rows = (list: NonNullable<typeof data>) => (
    <ol className="divide-y divide-stone-100">
      {list.map((r, i) => (
        <li key={r.id} className="flex items-start gap-3 py-3">
          <span className="w-6 shrink-0 pt-0.5 text-right text-sm font-semibold tabular-nums text-stone-500">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <Link to={`/admin/live/${r.id}`} className="font-semibold leading-snug text-cocoa hover:underline">{r.question}</Link>
            <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-stone-600">
              <span>{r.category}</span>
              <span><b className="text-cocoa tabular-nums">{formatCount(r.v15)}</b> in 15 min</span>
              <span><b className="text-cocoa tabular-nums">{formatCount(r.v60)}</b> in 1 hour</span>
              <span><b className="text-cocoa tabular-nums">{formatCount(r.vtoday)}</b> today</span>
              <span><b className="text-cocoa tabular-nums">{formatCount(r.networks)}</b> networks in 24 h</span>
              <span><b className="text-cocoa tabular-nums">{formatCount(r.engagement)}</b> views, results & shares in 1 h</span>
              <span>growth <b className="text-cocoa tabular-nums">{r.growth > 0 ? '+' : ''}{Math.round(r.growth * 100)}%</b></span>
            </p>
          </div>
          <span className="shrink-0 text-right">
            <span className="block text-lg font-semibold tabular-nums text-cocoa">{r.score.toFixed(0)}</span>
            <span className="block text-[11px] text-stone-500">score</span>
          </span>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="space-y-5">
      <Header title="Trending" subtitle="Polls gaining attention right now. Updated every minute." />
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Trending view" value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m.value, label: m.label }))} />
        {mode !== 'category' && (
          <>
            <label htmlFor="trend-cat" className="sr-only">Category</label>
            <select id="trend-cat" value={category} onChange={(e) => setCategory(e.target.value)} className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium">
              <option value="">All categories</option>
              {cats.data?.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
          </>
        )}
      </div>
      <p className="text-sm text-stone-600">{MODES.find((m) => m.value === mode)?.hint}</p>

      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="trending polls" />}
      {data && !data.length && <EmptyState title="Nothing is trending yet">Polls appear here once they get votes. Only polls open for voting are ranked.</EmptyState>}
      {data && data.length > 0 && (groups ? groups.map(([name, list]) => <Panel key={name} title={name}>{rows(list)}</Panel>) : <Panel>{rows(data)}</Panel>)}

      <details className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-700">
        <summary className="flex min-h-10 cursor-pointer items-center gap-2 font-semibold text-cocoa"><Info size={16} /> How the trending score works</summary>
        <p className="mt-2">score = 4 × votes in the last 15 minutes + votes in the last hour + 0.5 × distinct networks voting in 24 hours + 0.3 × views, results views and shares in the last hour + 10 × growth (only when growing).</p>
        <p className="mt-2">Growth compares the last hour with the hour before: (last hour − hour before) ÷ the larger of the hour before and 5, so a jump from 1 to 3 votes does not count as huge growth. Recent votes weigh most, so a poll falls back down once attention moves on. The score never changes vote counts or results.</p>
      </details>

      <Panel
        title="Activity alerts"
        hint="Patterns in the last 24 hours that may be worth a look. They describe voting activity, not whether anything is wrong: viral sharing, a classroom or an office can all produce them. Opinions are never flagged for what they say."
      >
        {alerts.error && <Retry error={alerts.error} onRetry={alerts.reload} />}
        {!alerts.data && !alerts.error && <Loading what="alerts" />}
        {alerts.data && !alerts.data.length && <p className="text-sm text-stone-500">No unusual voting patterns in the last 24 hours.</p>}
        {alerts.data && alerts.data.length > 0 && (
          <ul className="space-y-3">
            {alerts.data.map((a, i) => {
              const meta = ALERT_META[a.kind];
              const Icon = meta.icon;
              return (
                <li key={`${a.kind}-${a.pollId}-${i}`} className="flex gap-3 rounded-xl border border-stone-200 p-3">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-50 text-amber-800"><Icon size={16} aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-cocoa">{meta.title} <Pill tone="amber">Review</Pill></p>
                    <Link to={`/admin/live/${a.pollId}`} className="text-sm font-medium text-teal-800 hover:underline">{a.question}</Link>
                    <p className="mt-0.5 text-sm text-stone-700">{a.detail}</p>
                    <p className="mt-0.5 text-xs text-stone-500">{fmtDayHour(a.at)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
