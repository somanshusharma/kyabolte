import { Link } from 'react-router-dom';
import { fetchBehaviour } from '../lib/analytics';
import { formatCount } from '../lib/util';
import { BarList, Funnel, Legend, LineChart, SERIES, TableView } from './charts';
import { TrackingNote } from './OverviewPage';
import { describeRange, fmtDay, RangePicker, useRange } from './range';
import { Header, Loading, Panel, Retry, StatTile, formatDuration, useLoad } from './ui';

const share = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : '–');

const ENTRY_LABEL: Record<string, string> = { direct: 'Direct or bookmark', share: 'Shared link', search: 'Search engine', other: 'Another website' };

export function AudiencePage() {
  const { range } = useRange();
  const { data, error, reload } = useLoad(() => fetchBehaviour(range), [range]);

  return (
    <div className="space-y-5">
      <Header title="Audience analytics" subtitle={`How people move through KyaBolte · ${describeRange(range)}`} />
      <RangePicker />
      {error && <Retry error={error} onRetry={reload} />}
      {!data && !error && <Loading what="audience analytics" />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Sessions" value={data.sessions} hint="a session ends after 30 minutes idle" />
            <StatTile label="Visitors" value={data.visitors} hint={`${formatCount(data.returningVisitors)} returning (${share(data.returningVisitors, data.visitors)})`} />
            <StatTile label="Average session" value={formatDuration(data.avgSessionSeconds)} hint={`median ${formatDuration(data.medianSessionSeconds)}`} />
            <StatTile label="Polls viewed per session" value={data.avgPollsPerSession.toFixed(1)} />
            <StatTile label="View to vote" value={share(data.funnel[2]?.sessions ?? 0, data.funnel[1]?.sessions ?? 0)} hint="sessions that viewed a poll and voted" />
            <StatTile label="Vote to share" value={share(data.funnel[4]?.sessions ?? 0, data.funnel[2]?.sessions ?? 0)} hint="voting sessions that shared" />
            <StatTile label="Swipes" value={data.totals.swipes ?? 0} hint="moves between polls in the feed" />
            <StatTile label="Audio completion" value={share(data.totals.audio_completions ?? 0, data.totals.audio_plays ?? 0)} hint={data.totals.audio_plays ? `${formatCount(data.totals.audio_plays)} plays` : 'no audio plays recorded'} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Session funnel" hint="Sessions that reached each step at least once.">
              <Funnel steps={data.funnel.map((f) => ({ label: f.step, value: f.sessions }))} />
            </Panel>
            <Panel title="Session length" hint="Time from first to last activity in a session.">
              <BarList items={data.durationBuckets.map((b) => ({ key: b.label, label: b.label, value: b.sessions }))} />
            </Panel>
          </div>

          <Panel title="Daily visitors" hint="New visitors were first seen that day; returning visitors were seen on an earlier day.">
            {data.daily.length ? (
              <>
                <Legend items={[{ label: 'New', color: SERIES[1] }, { label: 'Returning', color: SERIES[0] }]} />
                <LineChart
                  ariaLabel="New and returning visitors per day"
                  labels={data.daily.map((d) => fmtDay(d.day))}
                  series={[
                    { label: 'New', color: SERIES[1], values: data.daily.map((d) => d.new) },
                    { label: 'Returning', color: SERIES[0], values: data.daily.map((d) => d.returning) },
                  ]}
                />
                <TableView caption="Daily visitors" columns={['Day', 'Active', 'New', 'Returning', 'Sessions', 'Average session']} rows={data.daily.map((d) => [fmtDay(d.day), d.active, d.new, d.returning, d.sessions, formatDuration(d.avgSessionSeconds)])} />
              </>
            ) : (
              <p className="text-sm text-stone-500">No visitors recorded in this period yet.</p>
            )}
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Devices" hint="From screen width only.">
              <BarList items={Object.entries(data.devices).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k[0].toUpperCase() + k.slice(1), value: v }))} />
              {!Object.keys(data.devices).length && <p className="text-sm text-stone-500">No sessions yet.</p>}
            </Panel>
            <Panel title="How sessions started">
              <BarList items={Object.entries(data.entries).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: ENTRY_LABEL[k] ?? k, value: v }))} />
              {!Object.keys(data.entries).length && <p className="text-sm text-stone-500">No sessions yet.</p>}
            </Panel>
          </div>

          <Panel title="Weekly retention" hint="Visitors grouped by the week they were first seen, and the share active again in each following week. Weeks start on Monday.">
            {data.retention.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="text-left text-stone-600">
                      <th scope="col" className="py-2 pr-3 font-semibold">First seen</th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">Visitors</th>
                      {[1, 2, 3, 4].map((w) => <th key={w} scope="col" className="px-1 py-2 text-center font-semibold">Week {w}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {data.retention.map((c) => (
                      <tr key={c.week} className="border-t border-stone-100">
                        <th scope="row" className="py-1.5 pr-3 text-left font-medium text-cocoa">{fmtDay(c.week)}</th>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(c.size)}</td>
                        {[1, 2, 3, 4].map((w) => {
                          const cell = c.weeks.find((x) => x.week === w);
                          if (!cell) return <td key={w} className="px-1 py-1.5 text-center text-stone-400">–</td>;
                          const p = c.size ? cell.active / c.size : 0;
                          // One hue, light to dark: darker means more of the group came back.
                          return (
                            <td key={w} className="px-1 py-1">
                              <span className="block rounded-md py-1 text-center tabular-nums" style={{ background: `rgba(15,118,110,${0.08 + p * 0.8})`, color: p > 0.45 ? '#fff' : '#1f1410' }} title={`${formatCount(cell.active)} of ${formatCount(c.size)}`}>
                                {(p * 100).toFixed(0)}%
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-stone-500">Retention appears once visitors have been tracked for more than a week.</p>
            )}
          </Panel>

          <Panel title="Poll conversion" hint="Views and votes per poll in sessions with tracking. Conversion is votes divided by views.">
            {data.pollConversion.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="text-left text-stone-600">
                      <th scope="col" className="py-2 pr-3 font-semibold">Poll</th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">Views</th>
                      <th scope="col" className="py-2 pr-3 text-right font-semibold">Votes</th>
                      <th scope="col" className="py-2 text-right font-semibold">Conversion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.pollConversion.map((p) => (
                      <tr key={p.id} className="border-t border-stone-100">
                        <td className="max-w-xs truncate py-1.5 pr-3"><Link to={`/admin/live/${p.id}`} className="hover:underline">{p.question}</Link></td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(p.views)}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{formatCount(p.votes)}</td>
                        <td className="py-1.5 text-right font-semibold tabular-nums">{share(p.votes, p.views)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-stone-500">No poll views recorded in this period yet.</p>
            )}
          </Panel>
          <TrackingNote />
        </>
      )}
    </div>
  );
}
