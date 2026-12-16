import { Clock, Lock, Medal, Target, Trophy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { fetchLeaderboard, fetchMyPoints, fetchPrediction, fetchPredictions, type PredictionFilter } from '../lib/play';
import { formatLabel } from '../lib/predictFormats';
import { formatCount, formatDateTime, friendlyError } from '../lib/util';
import { ContentBlocks } from '../components/slides/ContentBlocks';
import { PredictionPlay, outcomeText } from '../components/predict/PredictionPlay';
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
  const o = outcomeText(p);
  if (!o) return null;
  return <span className={`font-semibold ${o.good ? (p.state === 'resolved' ? 'text-teal-700' : 'text-brand-400') : 'text-ink-300'}`}>{o.text}</span>;
}

const PAGE_SIZE = 30;

export function PredictListPage() {
  const { user, ready } = useAuth();
  const [filter, setFilter] = useState<PredictionFilter>('open');
  const [items, setItems] = useState<Prediction[] | null>(null);
  const [points, setPoints] = useState<MyPoints | null>(null);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Goes up whenever the list restarts, so a late "Show more" answer is dropped.
  const list = useRef(0);

  async function showMore() {
    if (!items) return;
    const id = list.current;
    setLoadingMore(true);
    setError('');
    try {
      const next = await fetchPredictions(filter, PAGE_SIZE, items.length);
      if (id !== list.current) return;
      setItems([...items, ...next.filter((n) => !items.some((p) => p.id === n.id))]);
      setHasMore(next.length === PAGE_SIZE);
    } catch (err) {
      if (id === list.current) setError(friendlyError(err));
    } finally {
      if (id === list.current) setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    list.current += 1;
    setItems(null);
    setHasMore(false);
    setLoadingMore(false);
    setError('');
    fetchPredictions(filter, PAGE_SIZE)
      .then((r) => {
        if (!alive) return;
        setItems(r);
        setHasMore(r.length === PAGE_SIZE);
      })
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
                    {formatLabel(p.format)} · {formatCount(p.entries)} {p.entries === 1 ? 'prediction' : 'predictions'} · up to {p.points} points
                  </span>
                  <Outcome p={p} />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items && hasMore && (
        <button type="button" disabled={loadingMore} onClick={() => void showMore()} className="mt-4 w-full rounded-2xl bg-ink-700 px-4 py-3 text-sm font-semibold hover:bg-ink-600 disabled:opacity-60">
          {loadingMore ? 'Loading…' : 'Show more'}
        </button>
      )}
    </Page>
  );
}

export function PredictDetailPage() {
  const { slug = '' } = useParams();
  const { user, ready } = useAuth();
  const [p, setP] = useState<Prediction | null | undefined>(undefined);
  const [error, setError] = useState('');

  const load = () =>
    fetchPrediction(slug)
      .then(setP)
      .catch((err) => {
        setError(friendlyError(err));
        setP(null);
      });

  useEffect(() => {
    if (ready) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, ready, user?.id]);

  if (p === undefined) return <Page title="Prediction" back={{ to: '/predict', label: 'Predictions' }}><p className="mt-4 text-sm text-ink-300">Loading…</p></Page>;
  if (!p)
    return (
      <Page title="Prediction not found" back={{ to: '/predict', label: 'Predictions' }}>
        <p className="mt-4 text-sm text-ink-300">{error || 'This prediction is not available.'}</p>
      </Page>
    );

  return (
    <Page title={p.question} back={{ to: '/predict', label: 'Predictions' }} intro={p.details}>
      {p.imageUrl && <img src={p.imageUrl} alt="" className="mt-3 max-h-64 w-full rounded-2xl object-cover" />}
      <ContentBlocks blocks={p.contentBlocks} tone="light" />
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-300">
        {p.state === 'open' ? <Clock size={15} /> : <Lock size={15} />} {stateLabel(p)} · {formatLabel(p.format)}
      </p>

      <div className="mt-3">
        <PredictionPlay key={p.id} p={p} onUpdate={setP} onRefresh={() => void load()} />
      </div>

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
