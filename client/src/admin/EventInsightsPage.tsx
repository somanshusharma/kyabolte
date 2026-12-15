import { MessageSquareQuote, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { fetchEventReport, type ReportedEvent } from '../lib/analytics';
import { formatCount } from '../lib/util';
import { BarList, ColumnChart, TableView } from './charts';
import { describeRange, fmtDay, RangePicker, useRange } from './range';
import { PovModeration, PredictionManager } from './PlayAdmin';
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
        <p>
          Nobody has written a reason yet. Voters can explain their choice from the Why button after voting, and this screen fills in from those real
          submissions. Nothing here is estimated or sample data.
        </p>
      }
      extra={<PovModeration />}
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
        <p>
          No predictions have been made yet. Create one below and open it; activity appears here from real entries. The public leaderboard ranks
          accounts by points from verified results only. Nothing here is estimated or sample data.
        </p>
      }
      extra={<PredictionManager />}
    />
  );
}
