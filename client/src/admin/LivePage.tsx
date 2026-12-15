import { ArrowLeft, ExternalLink, Radio } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { buildTrend, fetchLivePoll, fetchLivePolls, type IntervalMinutes } from '../lib/analytics';
import { supabase } from '../lib/supabase';
import { formatCount } from '../lib/util';
import { ColumnChart, Legend, LineChart, ShareBar, TableView, seriesColor } from './charts';
import { fmtDayHour, fmtHour } from './range';
import { EmptyState, Header, Loading, Panel, Pill, Retry, Segmented, StatTile, pollLink, useLoad } from './ui';

/**
 * Calls `onVote` (debounced) whenever a vote is stored, for one poll or all.
 * Admins can read every vote under row level security, so Realtime delivers them.
 */
function useVoteStream(onVote: () => void, pollId?: string) {
  const [connected, setConnected] = useState(false);
  const cb = useRef(onVote);
  cb.current = onVote;
  useEffect(() => {
    let timer: number | undefined;
    const channel = supabase
      .channel(`admin-votes-${pollId ?? 'all'}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'votes', ...(pollId ? { filter: `poll_id=eq.${pollId}` } : {}) },
        () => {
          window.clearTimeout(timer);
          timer = window.setTimeout(() => cb.current(), 1500);
        },
      )
      .subscribe((status) => setConnected(status === 'SUBSCRIBED'));
    return () => {
      window.clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [pollId]);
  return connected;
}

function LiveBadge({ on }: { on: boolean }) {
  return on ? (
    <Pill tone="green"><Radio size={13} aria-hidden /> Live updates on</Pill>
  ) : (
    <Pill tone="stone">Connecting to live updates…</Pill>
  );
}

const pct = (n: number, total: number) => (total ? (n / total) * 100 : 0);

export function LivePollsList() {
  const { data, error, reload } = useLoad(fetchLivePolls, []);
  const connected = useVoteStream(reload);
  // Velocity windows move with the clock even without new votes.
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && reload(), 30000);
    return () => window.clearInterval(t);
  }, [reload]);

  const sorted = useMemo(() => [...(data ?? [])].sort((a, b) => b.last15m - a.last15m || b.last60m - a.last60m || b.totalVotes - a.totalVotes), [data]);

  return (
    <div className="space-y-5">
      <Header title="Live analytics" subtitle="Polls open for voting right now, busiest in the last 15 minutes first.">
        <LiveBadge on={connected} />
      </Header>
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="live polls" />}
      {data && !sorted.length && <EmptyState title="No polls are open for voting">Publish a poll in Poll Manager and it will appear here.</EmptyState>}
      <ul className="grid gap-3 lg:grid-cols-2">
        {sorted.map((p) => (
          <li key={p.id}>
            <Link to={`/admin/live/${p.id}`} className="block h-full rounded-2xl border border-stone-200 bg-white p-4 transition-colors hover:border-teal-700">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-stone-500">{p.category}</span>
                {p.sponsored && <Pill>Sponsored</Pill>}
                {p.last5m > 0 && <Pill tone="green">Active</Pill>}
              </div>
              <p className="mt-1 text-base font-semibold leading-snug text-cocoa">{p.question}</p>
              <div className="mt-3"><ShareBar parts={p.options.map((o, i) => ({ label: o.text, value: o.votes, color: seriesColor(i) }))} /></div>
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-stone-600">
                {p.options.map((o, i) => (
                  <li key={o.id} className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full" style={{ background: seriesColor(i) }} aria-hidden />
                    {o.text} <b className="text-cocoa">{pct(o.votes, p.totalVotes).toFixed(1)}%</b>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 grid grid-cols-5 gap-2 border-t border-stone-100 pt-3 text-center">
                {[
                  ['Total', p.totalVotes],
                  ['1 min', p.last1m],
                  ['5 min', p.last5m],
                  ['15 min', p.last15m],
                  ['1 hour', p.last60m],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{k}</dt>
                    <dd className="text-sm font-semibold tabular-nums text-cocoa">{formatCount(v as number)}</dd>
                  </div>
                ))}
              </dl>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Window = '1h' | '6h' | '24h' | '7d' | '30d';
const WINDOW_MS: Record<Window, number> = { '1h': 36e5, '6h': 216e5, '24h': 864e5, '7d': 6048e5, '30d': 2592e6 };
const WINDOW_LABEL: Record<Window, string> = { '1h': 'Last hour', '6h': '6 hours', '24h': '24 hours', '7d': '7 days', '30d': '30 days' };
/** The server returns at most 720 buckets, so very fine intervals are only offered for short windows. */
const fits = (w: Window, i: IntervalMinutes) => WINDOW_MS[w] / (i * 60000) <= 720;

export function LivePollDetail() {
  const { id = '' } = useParams();
  const [win, setWin] = useState<Window>('6h');
  const [interval, setInterval] = useState<IntervalMinutes>(5);
  const [tick, setTick] = useState(0);
  const from = useMemo(() => new Date(Date.now() - WINDOW_MS[win]), [win, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, error, reload } = useLoad(() => fetchLivePoll(id, interval, from), [id, interval, from]);
  const connected = useVoteStream(() => setTick((t) => t + 1), id);
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && setTick((x) => x + 1), 30000);
    return () => window.clearInterval(t);
  }, []);

  function chooseWindow(w: Window) {
    setWin(w);
    if (!fits(w, interval)) setInterval(([1, 5, 15, 60] as IntervalMinutes[]).find((i) => fits(w, i)) ?? 60);
  }

  const trend = useMemo(() => (data ? buildTrend(data) : []), [data]);
  const short = data ? WINDOW_MS[win] <= 864e5 : true;
  const labels = trend.map((p) => (short ? fmtHour(p.t) : fmtDayHour(p.t)));
  const tipLabels = trend.map((p) => `${fmtDayHour(p.t)} (${interval} min)`);
  const windowVotes = trend.reduce((s, p) => s + p.bucketTotal, 0);

  return (
    <div className="space-y-5">
      <Link to="/admin/live" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-cocoa">
        <ArrowLeft size={16} /> All live polls
      </Link>
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="poll analytics" />}
      {data && (
        <>
          <Header
            title={data.question}
            subtitle={
              <span className="flex flex-wrap items-center gap-2">
                <span>{data.category}</span>
                {data.live && !data.closed ? <Pill tone="green">Open for voting</Pill> : data.closed ? <Pill tone="amber">Closed</Pill> : <Pill>Not published</Pill>}
                <span>{formatCount(data.totalVotes)} votes in total</span>
              </span>
            }
          >
            <LiveBadge on={connected} />
            <a href={pollLink(data.slug)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-teal-800 hover:underline">
              <ExternalLink size={15} /> Open poll
            </a>
          </Header>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile live={data.velocity.last1m > 0} label="Last minute" value={data.velocity.last1m} hint="votes" />
            <StatTile label="Last 5 minutes" value={data.velocity.last5m} current={data.velocity.last5m} previous={data.velocity.prev5m} hint={`${(data.velocity.last5m / 5).toFixed(1)} votes a minute`} />
            <StatTile label="Last 15 minutes" value={data.velocity.last15m} hint={`${(data.velocity.last15m / 15).toFixed(1)} votes a minute`} />
            <StatTile label="Last hour" value={data.velocity.last60m} hint={`${(data.velocity.last60m / 60).toFixed(1)} votes a minute`} />
          </div>

          <Panel title="Current result" hint="Share of every vote cast on this poll.">
            <ul className="space-y-3">
              {data.options.map((o, i) => (
                <li key={o.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: seriesColor(i) }} aria-hidden /><span className="truncate font-medium text-cocoa">{o.text}</span></span>
                    <span className="shrink-0 tabular-nums text-stone-600"><b className="text-cocoa">{pct(o.votes, data.totalVotes).toFixed(1)}%</b> · {formatCount(o.votes)}</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-stone-100"><div className="h-2 rounded-full" style={{ width: `${pct(o.votes, data.totalVotes)}%`, background: seriesColor(i) }} /></div>
                </li>
              ))}
            </ul>
          </Panel>

          <div className="flex flex-wrap items-center gap-2">
            <Segmented<Window> label="Time window" value={win} onChange={chooseWindow} options={(Object.keys(WINDOW_MS) as Window[]).map((w) => ({ value: w, label: WINDOW_LABEL[w] }))} />
            <Segmented<IntervalMinutes>
              label="Interval"
              value={interval}
              onChange={setInterval}
              options={([1, 5, 15, 60] as IntervalMinutes[]).filter((i) => fits(win, i)).map((i) => ({ value: i, label: i === 60 ? 'Hourly' : `${i} min` }))}
            />
          </div>

          <Panel title={`Votes per ${interval === 60 ? 'hour' : `${interval} minutes`}`} hint={`${formatCount(windowVotes)} votes in this window.`}>
            <ColumnChart labels={labels} tooltipLabels={tipLabels} values={trend.map((p) => p.bucketTotal)} unit={['vote', 'votes']} ariaLabel="Votes per interval" />
          </Panel>

          <div className="grid gap-5 xl:grid-cols-2">
            <Panel title="Cumulative share" hint="Of all votes cast up to each point in time (including votes before this window), the share each option had. This is how the public result moved.">
              <Legend items={data.options.map((o, i) => ({ label: o.text, color: seriesColor(i) }))} />
              <LineChart percent ariaLabel="Cumulative share of votes by option" labels={labels} series={data.options.map((o, i) => ({ label: o.text, color: seriesColor(i), values: trend.map((p) => (p.cumulativeTotal ? p.cumulativePct[i] : null)) }))} />
            </Panel>
            <Panel title="Share within each interval" hint={`Only the votes cast inside each ${interval === 60 ? 'hour' : `${interval}-minute interval`}. Swings more, and shows who is voting now. Gaps mean no votes in that interval.`}>
              <Legend items={data.options.map((o, i) => ({ label: o.text, color: seriesColor(i) }))} />
              <LineChart percent ariaLabel="Share of votes within each interval by option" labels={labels} series={data.options.map((o, i) => ({ label: o.text, color: seriesColor(i), values: trend.map((p) => (p.intervalPct ? p.intervalPct[i] : null)) }))} />
            </Panel>
          </div>
          <TableView
            caption="Votes and shares per interval"
            columns={['Interval starting', 'Votes', ...data.options.flatMap((o) => [`${o.text}: votes`, `${o.text}: share in interval`, `${o.text}: cumulative share`])]}
            rows={trend
              .filter((p) => p.bucketTotal > 0)
              .map((p) => [fmtDayHour(p.t), p.bucketTotal, ...data.options.flatMap((_, i) => [p.counts[i], p.intervalPct ? `${p.intervalPct[i].toFixed(1)}%` : '–', `${p.cumulativePct[i].toFixed(1)}%`])])}
          />
        </>
      )}
    </div>
  );
}
