import { RefreshCw } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { fetchPlatformOverview } from '../lib/analytics';
import { formatCount } from '../lib/util';
import { BarList, ColumnChart, Legend, LineChart, SERIES, TableView } from './charts';
import { describeRange, fmtDay, fmtDayHour, fmtHour, RangePicker, useRange } from './range';
import { Header, Loading, Panel, Retry, StatTile, formatDuration, small, useLoad } from './ui';

/** Behaviour events (sessions, visitors) were first recorded on this day. Votes go back further. */
export const TRACKING_STARTED = '2026-12-15';

export function TrackingNote() {
  return (
    <p className="text-xs text-stone-500">
      Votes are counted from every stored vote. Sessions, visitors and other behaviour come from anonymous events recorded since {fmtDay(TRACKING_STARTED)} 2026, so earlier days show votes only.
    </p>
  );
}

export function OverviewPage() {
  const { range, refresh } = useRange();
  const { data, error, loading, reload } = useLoad(() => fetchPlatformOverview(range), [range]);

  // Keep "active now" and today's numbers fresh while the screen is open.
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && reload(), 60000);
    return () => window.clearInterval(t);
  }, [reload]);

  const labels = data ? data.series.map((p) => (data.hourly ? fmtHour(p.t) : fmtDay(p.t))) : [];
  const tipLabels = data ? data.series.map((p) => (data.hourly ? fmtDayHour(p.t) : fmtDay(p.t))) : [];

  return (
    <div className="space-y-5">
      <Header title="Overview" subtitle={`Platform activity · ${describeRange(range)} · Indian time`}>
        <button type="button" onClick={refresh} className={small} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} /> Refresh
        </button>
      </Header>
      <RangePicker />

      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="overview" />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile live label="Active now" value={data.activeNow} hint="devices seen in the last 5 minutes" />
            <StatTile label="Votes" value={data.votes} current={data.votes} previous={data.votesPrev} hint={`${formatCount(data.votesAllTime)} all time`} />
            <StatTile label="Sessions" value={data.sessions} current={data.sessions} previous={data.sessionsPrev} />
            <StatTile label="Average session" value={formatDuration(data.avgSessionSeconds)} current={data.avgSessionSeconds || undefined} previous={data.avgSessionSecondsPrev || undefined} />
            <StatTile label="Visitors" value={data.visitors} hint={`${formatCount(data.returningVisitors)} returning`} />
            <StatTile label="Votes per session" value={data.votesPerSession.toFixed(2)} hint="sessions with tracking only" />
            <StatTile label="Live polls" value={data.livePolls} hint={`${formatCount(data.totalPolls)} published · ${formatCount(data.pollsCreated)} created in period`} />
            <StatTile label="POV submissions" value={data.povSubmissions} hint={data.povSubmissions ? undefined : 'none recorded in this period'} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <StatTile label="Daily active" value={data.dau} hint="last day of range" />
            <StatTile label="Weekly active" value={data.wau} hint="7 days to end of range" />
            <StatTile label="Monthly active" value={data.mau} hint="30 days to end of range" />
          </div>

          <Panel title={data.hourly ? 'Votes per hour' : 'Votes per day'} hint="Every stored vote, by the time it was cast.">
            {data.series.length ? (
              <>
                <ColumnChart labels={labels} tooltipLabels={tipLabels} values={data.series.map((p) => p.votes)} unit={['vote', 'votes']} ariaLabel={`Votes per ${data.hourly ? 'hour' : 'day'}`} />
                <TableView caption="Votes" columns={[data.hourly ? 'Hour' : 'Day', 'Votes']} rows={data.series.map((p, i) => [tipLabels[i], p.votes])} />
              </>
            ) : (
              <p className="text-sm text-stone-500">No votes in this period.</p>
            )}
          </Panel>

          <Panel title={data.hourly ? 'Sessions and visitors per hour' : 'Sessions and visitors per day'} hint="A visitor is one browser, identified only by a random anonymous id.">
            <Legend items={[{ label: 'Sessions', color: SERIES[0] }, { label: 'Visitors', color: SERIES[2] }]} />
            <LineChart
              ariaLabel="Sessions and visitors"
              labels={labels}
              series={[
                { label: 'Sessions', color: SERIES[0], values: data.series.map((p) => p.sessions) },
                { label: 'Visitors', color: SERIES[2], values: data.series.map((p) => p.visitors) },
              ]}
            />
            <TableView caption="Sessions and visitors" columns={[data.hourly ? 'Hour' : 'Day', 'Sessions', 'Visitors']} rows={data.series.map((p, i) => [tipLabels[i], p.sessions, p.visitors])} />
          </Panel>

          <Panel title="Most voted polls in this period" action={<Link to="/admin/live" className="text-sm font-semibold text-teal-800 hover:underline">Live analytics</Link>}>
            {data.topPolls.length ? (
              <BarList
                items={data.topPolls.map((p) => ({
                  key: p.id,
                  value: p.votes,
                  title: `${formatCount(p.totalVotes)} votes all time`,
                  label: <Link to={`/admin/live/${p.id}`} className="hover:underline">{p.question}</Link>,
                }))}
              />
            ) : (
              <p className="text-sm text-stone-500">No votes in this period.</p>
            )}
          </Panel>
          <TrackingNote />
        </>
      )}
    </div>
  );
}
