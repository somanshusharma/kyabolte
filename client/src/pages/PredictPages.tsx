import { Check, Clock, ExternalLink, Lock, Medal, Target, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { fetchLeaderboard, fetchMyPoints, fetchPrediction, fetchPredictions, submitPrediction, type PredictionFilter } from '../lib/play';
import { percentages } from '../lib/results';
import { formatCount, formatDateTime, friendlyError } from '../lib/util';
import type { Leaderboard, MyPoints, Prediction } from '../types';
import { Page } from './PlayPages';

const filters: { id: PredictionFilter; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'locked', label: 'Awaiting result' },
  { id: 'resolved', label: 'Results' },
  { id: 'mine', label: 'My predictions' },
];

function stateLabel(p: Prediction) {
  if (p.state === 'open') return `Closes ${formatDateTime(p.closesAt)}`;
  if (p.state === 'locked') return 'Locked · awaiting verified result';
  if (p.state === 'void') return 'Cancelled';
  return 'Result announced';
}

function Outcome({ p }: { p: Prediction }) {
  if (!p.myOptionId) return null;
  if (p.state === 'resolved')
    return p.myPoints && p.myPoints > 0 ? (
      <span className="font-semibold text-teal-700">You called it · +{p.myPoints} points</span>
    ) : (
      <span className="font-semibold text-ink-300">Not this time</span>
    );
  if (p.state === 'void') return <span className="text-ink-300">No points (cancelled)</span>;
  return <span className="font-semibold text-brand-400">Your prediction is in</span>;
}

export function PredictListPage() {
  const { user, ready } = useAuth();
  const [filter, setFilter] = useState<PredictionFilter>('open');
  const [items, setItems] = useState<Prediction[] | null>(null);
  const [points, setPoints] = useState<MyPoints | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setItems(null);
    setError('');
    fetchPredictions(filter)
      .then((r) => alive && setItems(r))
      .catch((err) => alive && setError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [filter, ready, user?.id]);

  useEffect(() => {
    if (ready) fetchMyPoints().then(setPoints).catch(() => {});
  }, [ready, user?.id]);

  const chip = (on: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'bg-cocoa text-ink-900' : 'bg-ink-700 text-cocoa hover:bg-ink-600'}`;

  return (
    <Page
      title="Predictions"
      intro="Call what happens next. Correct calls earn free points for the leaderboard. No money, no stakes: points have no cash value."
    >
      <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-ink-600 bg-white px-4 py-3">
        <p className="text-sm">
          <span className="font-display text-xl font-extrabold tabular-nums">{points?.points ?? 0}</span> points
          {points ? ` · ${points.correct} correct · ${points.pending} pending` : ''}
        </p>
        <Link to="/leaderboard" className="flex items-center gap-1.5 rounded-full bg-ink-700 px-3 py-1.5 text-sm font-medium hover:bg-ink-600">
          <Trophy size={15} /> Leaderboard
        </Link>
      </div>

      <div role="tablist" className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
        {filters.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)} className={chip(filter === f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      {!items && !error && <p className="mt-4 text-sm text-ink-300">Loading…</p>}
      {items && items.length === 0 && (
        <p className="mt-4 text-sm text-ink-300">
          {filter === 'open'
            ? 'No predictions are open right now. New ones are added regularly.'
            : filter === 'mine'
              ? 'You have not made any predictions yet.'
              : 'Nothing here yet.'}
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {items.map((p) => (
            <li key={p.id}>
              <Link to={`/predict/${p.slug}`} className="block rounded-2xl border border-ink-600 bg-white px-4 py-3.5 hover:border-brand-400">
                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-300">
                  {p.category && <span className="font-semibold text-teal-700">{p.category.name}</span>}
                  <span className="flex items-center gap-1">
                    {p.state === 'open' ? <Clock size={12} /> : <Lock size={12} />} {stateLabel(p)}
                  </span>
                </p>
                <p className="mt-1 font-medium leading-snug">{p.question}</p>
                <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-ink-300">
                  <span>
                    {formatCount(p.entries)} {p.entries === 1 ? 'prediction' : 'predictions'} · {p.points} points for a correct call
                  </span>
                  <Outcome p={p} />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

export function PredictDetailPage() {
  const { slug = '' } = useParams();
  const { user, ready } = useAuth();
  const [p, setP] = useState<Prediction | null | undefined>(undefined);
  const [choice, setChoice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    fetchPrediction(slug)
      .then(setP)
      .catch((err) => {
        setError(friendlyError(err));
        setP(null);
      });
  }, [slug, ready, user?.id]);

  async function submit() {
    if (!p || !choice || busy) return;
    setBusy(true);
    setError('');
    try {
      setP(await submitPrediction(p.id, choice));
      setConfirming(false);
    } catch (err) {
      setError(friendlyError(err));
      // A deadline may have passed while the page was open: show the current state.
      fetchPrediction(slug).then(setP, () => {});
    } finally {
      setBusy(false);
    }
  }

  if (p === undefined) return <Page title="Prediction" back={{ to: '/predict', label: 'Predictions' }}><p className="mt-4 text-sm text-ink-300">Loading…</p></Page>;
  if (!p)
    return (
      <Page title="Prediction not found" back={{ to: '/predict', label: 'Predictions' }}>
        <p className="mt-4 text-sm text-ink-300">{error || 'This prediction is not available.'}</p>
      </Page>
    );

  const counts = p.counts ? p.options.map((o) => p.counts?.[o.id] ?? 0) : null;
  const pcts = counts ? percentages(counts) : null;
  const canPredict = p.state === 'open' && !p.myOptionId;

  return (
    <Page title={p.question} back={{ to: '/predict', label: 'Predictions' }} intro={p.details}>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-300">
        {p.state === 'open' ? <Clock size={15} /> : <Lock size={15} />} {stateLabel(p)} · {p.points} points for a correct call
      </p>

      <div className="mt-4 flex flex-col gap-2">
        {p.options.map((o, i) => {
          const mine = p.myOptionId === o.id;
          const right = p.state === 'resolved' && p.resolvedOptionId === o.id;
          const selected = choice === o.id;
          return (
            <button
              key={o.id}
              type="button"
              disabled={!canPredict || busy}
              onClick={() => {
                setChoice(o.id);
                setConfirming(true);
              }}
              className={`relative overflow-hidden rounded-2xl border px-4 py-3.5 text-left font-semibold transition-colors ${
                right ? 'border-teal-700 bg-[#E3F7F3]' : mine || selected ? 'border-brand-400 bg-[#FFF1E8]' : 'border-ink-600 bg-white'
              } ${canPredict ? 'hover:border-brand-400' : ''}`}
            >
              {pcts && <span className="absolute inset-y-0 left-0 bg-ink-700/50" style={{ width: `${pcts[i]}%` }} aria-hidden />}
              <span className="relative flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  {right && <Check size={17} className="text-teal-700" aria-label="Verified result" />}
                  {o.text}
                  {mine && <span className="rounded-full bg-brand-500 px-2 py-0.5 text-xs">Your call</span>}
                </span>
                {pcts && <span className="tabular-nums text-sm">{pcts[i]}%</span>}
              </span>
            </button>
          );
        })}
      </div>
      {pcts && <p className="mt-2 text-xs text-ink-300">How {formatCount(p.entries)} people predicted. This is not a forecast of the result.</p>}
      {!pcts && p.state === 'open' && <p className="mt-2 text-xs text-ink-300">You will see how others predicted after you make your call.</p>}

      {confirming && choice && canPredict && (
        <div role="dialog" aria-label="Confirm prediction" className="mt-4 rounded-2xl border border-brand-400 bg-white p-4">
          <p className="font-semibold">Lock in “{p.options.find((o) => o.id === choice)?.text}”?</p>
          <p className="mt-1 text-sm text-ink-300">You cannot change a prediction after you submit it.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={submit} disabled={busy} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
              {busy ? 'Submitting…' : 'Lock it in'}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                setChoice(null);
              }}
              className="rounded-xl bg-ink-700 px-4 py-2.5 text-sm font-semibold hover:bg-ink-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}

      {p.myOptionId && (
        <p className="mt-4 text-sm">
          <Outcome p={p} />
        </p>
      )}

      {(p.state === 'resolved' || p.state === 'void') && (
        <section className="mt-5 rounded-2xl border border-ink-600 bg-white p-4 text-sm">
          <p className="font-semibold">{p.state === 'resolved' ? 'Verified result' : 'Cancelled'}</p>
          {p.resolutionNote && <p className="mt-1 leading-relaxed">{p.resolutionNote}</p>}
          {p.resolutionSource && (
            <a href={p.resolutionSource} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-brand-300 hover:text-cocoa">
              Source <ExternalLink size={13} />
            </a>
          )}
          {p.resolvedAt && <p className="mt-2 text-xs text-ink-300">{formatDateTime(p.resolvedAt)}</p>}
        </section>
      )}

      <p className="mt-6 text-xs leading-relaxed text-ink-300">
        Free to play. Points have no cash value. Results are entered by KyaBolte staff only after the outcome is verified.{' '}
        <Link to="/terms" className="font-medium text-brand-300">
          Rules
        </Link>
      </p>
    </Page>
  );
}

export function LeaderboardPage() {
  const { user, ready } = useAuth();
  const [period, setPeriod] = useState<Leaderboard['period']>('week');
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setBoard(null);
    fetchLeaderboard(period)
      .then((b) => alive && setBoard(b))
      .catch((err) => alive && setError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [period, ready, user?.id]);

  const chip = (on: boolean) => `flex-1 rounded-full px-3 py-2 text-sm font-medium ${on ? 'bg-cocoa text-ink-900' : 'bg-ink-700 hover:bg-ink-600'}`;

  return (
    <Page
      title="Leaderboard"
      intro={`Points from correct predictions. To appear, you need an account and at least ${board?.minResolved ?? 3} predictions with a verified result.`}
    >
      <div className="mt-4 flex gap-2">
        {(['week', 'month', 'all'] as const).map((p) => (
          <button key={p} type="button" onClick={() => setPeriod(p)} className={chip(period === p)} aria-pressed={period === p}>
            {p === 'week' ? 'This week' : p === 'month' ? 'This month' : 'All time'}
          </button>
        ))}
      </div>

      {board?.me && (
        <p className="mt-4 rounded-2xl bg-[#FFF1E8] px-4 py-3 text-sm">
          You are <strong>#{board.me.rank}</strong> with {board.me.points} points.
        </p>
      )}
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      {!board && !error && <p className="mt-4 text-sm text-ink-300">Loading…</p>}
      {board && board.rows.length === 0 && (
        <p className="mt-4 text-sm text-ink-300">
          No one qualifies for this period yet.{' '}
          <Link to="/predict" className="font-medium text-brand-300 hover:text-cocoa">
            Make a prediction
          </Link>
        </p>
      )}
      {board && board.rows.length > 0 && (
        <ol className="mt-4 overflow-hidden rounded-2xl border border-ink-600 bg-white">
          {board.rows.map((r) => (
            <li key={`${r.rank}-${r.name}`} className={`flex items-center gap-3 border-b border-ink-600 px-4 py-3 last:border-0 ${r.isMe ? 'bg-[#FFF1E8]' : ''}`}>
              <span className="w-8 text-center font-display text-lg font-extrabold tabular-nums">
                {r.rank <= 3 ? <Medal size={20} className={r.rank === 1 ? 'mx-auto text-[#D4A017]' : r.rank === 2 ? 'mx-auto text-stone-400' : 'mx-auto text-[#B4651E]'} aria-label={`Rank ${r.rank}`} /> : r.rank}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {r.name}
                  {r.isMe && <span className="ml-1.5 text-xs font-medium text-brand-400">(you)</span>}
                </span>
                <span className="block text-xs text-ink-300">
                  {r.correct} correct{r.badges.length ? ` · ${r.badges.join(' · ')}` : ''}
                </span>
              </span>
              <span className="font-display text-lg font-extrabold tabular-nums">{r.points}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-300">
        <Target size={13} /> Points are awarded by the server when a result is verified. They cannot be bought or transferred.
      </p>
    </Page>
  );
}
