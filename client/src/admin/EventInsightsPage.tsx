import { MessageSquareQuote, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fetchEventReport, type ReportedEvent } from '../lib/analytics';
import { formatCount } from '../lib/util';
import { BarList, ColumnChart, TableView } from './charts';
import { describeRange, fmtDay, RangePicker, useRange } from './range';
import { EmptyState, Header, Loading, Panel, Retry, StatTile, useLoad } from './ui';

function EventInsights({
  event,
  title,
  noun,
  icon,
  notLive,
  extra,
}: {
  event: ReportedEvent;
  title: string;
  noun: [string, string];
  icon: ReactNode;
  notLive: ReactNode;
  extra?: ReactNode;
}) {
  const { range } = useRange();
  const { data, error, reload } = useLoad(() => fetchEventReport(event, range), [event, range]);

  return (
    <div className="space-y-5">
      <Header title={title} subtitle={describeRange(range)} />
      <RangePicker />
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what={title.toLowerCase()} />}
      {data && data.allTime === 0 && (
        <EmptyState icon={icon} title={`No ${noun[1]} recorded yet`}>
          {notLive}
        </EmptyState>
      )}
      {data && data.allTime > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label={noun[1][0].toUpperCase() + noun[1].slice(1)} value={data.total} hint={`${formatCount(data.allTime)} all time`} />
            <StatTile label="People" value={data.uniqueDevices} hint="distinct anonymous devices" />
            <StatTile label={`Per 100 votes`} value={data.votes ? ((data.total / data.votes) * 100).toFixed(1) : '–'} hint={`${formatCount(data.votes)} votes in period`} />
            <StatTile label={`Per person`} value={data.uniqueDevices ? (data.total / data.uniqueDevices).toFixed(1) : '–'} />
          </div>
          <Panel title={`${noun[1][0].toUpperCase() + noun[1].slice(1)} per day`}>
            <ColumnChart labels={data.daily.map((d) => fmtDay(d.day))} values={data.daily.map((d) => d.n)} unit={noun} ariaLabel={`${noun[1]} per day`} />
            <TableView caption={`${noun[1]} per day`} columns={['Day', noun[1]]} rows={data.daily.map((d) => [fmtDay(d.day), d.n])} />
          </Panel>
          <Panel title="By poll" hint={`Polls with the most ${noun[1]} in this period.`}>
            {data.polls.length ? (
              <BarList items={data.polls.map((p) => ({ key: p.id, value: p.n, title: `${formatCount(p.votes)} votes`, label: <Link to={`/admin/live/${p.id}`} className="hover:underline">{p.question}</Link> }))} />
            ) : (
              <p className="text-sm text-stone-500">None in this period.</p>
            )}
          </Panel>
        </>
      )}
      {extra}
    </div>
  );
}

export function PovInsightsPage() {
  return (
    <EventInsights
      event="pov_submitted"
      title="POV insights"
      noun={['POV', 'POVs']}
      icon={<MessageSquareQuote size={20} />}
      notLive={
        <>
          <p>The public site does not offer POV (point of view) submissions yet, so there is nothing to report.</p>
          <p className="mt-2">Tracking is ready: when the feature sends a <code className="rounded bg-stone-100 px-1">pov_submitted</code> event, this screen fills in automatically. Nothing here is estimated or sample data.</p>
        </>
      }
    />
  );
}

export function PredictionsPage() {
  return (
    <EventInsights
      event="prediction_submitted"
      title="Predictions & leaderboard"
      noun={['prediction', 'predictions']}
      icon={<Trophy size={20} />}
      notLive={
        <>
          <p>The public site does not take predictions yet, so there is no activity or leaderboard to show.</p>
          <p className="mt-2">Tracking is ready for <code className="rounded bg-stone-100 px-1">prediction_submitted</code> events. A predictor leaderboard also needs each prediction's outcome to be stored and resolved; until then this screen will rank polls by prediction activity only. Nothing here is estimated or sample data.</p>
        </>
      }
    />
  );
}
