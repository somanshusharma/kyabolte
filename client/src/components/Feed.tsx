import { ChevronDown, ChevronUp } from 'lucide-react';
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { castVote, fetchFeed, fetchPoll, trackView } from '../lib/data';
import { fetchPrediction, fetchPredictions, setLike, setSaved } from '../lib/play';
import { track } from '../lib/track';
import { friendlyError } from '../lib/util';
import type { FeedSort, Poll, Prediction } from '../types';
import { FeedCard, type Stage } from './FeedCard';
import { PovSheet } from './PovSheet';
import { ShareSheet } from './ShareSheet';
import { dialogOpen } from './Sheet';
import { PredictionSlide } from './slides/PredictionSlide';

export type Filter = { kind: 'sort'; sort: FeedSort } | { kind: 'category'; slug: string };
type Slide = { key: string; kind: 'poll'; poll: Poll } | { key: string; kind: 'prediction'; prediction: Prediction };

/** A prediction slide follows every this many questions. */
const PREDICTION_EVERY = 4;
/** Predictions fetched with each page of questions: a little more than one page uses. */
const PREDICTION_PAGE = 4;
/** Slides this far from the one on screen are drawn; the rest are empty frames of the same size. */
const WINDOW = 2;
/** A result older than this is fetched again when its slide comes back on screen. */
const FRESH_MS = 30_000;
/** How long a feed is kept after leaving it, so coming back lands on the same slide. */
const KEEP_MS = 15 * 60_000;

/** Questions with an open prediction after every few, in a stable order. */
function interleave(polls: Poll[], predictions: Prediction[]): Slide[] {
  const out: Slide[] = [];
  let next = 0;
  polls.forEach((poll, i) => {
    out.push({ key: poll.id, kind: 'poll', poll });
    if ((i + 1) % PREDICTION_EVERY === 0 && next < predictions.length) {
      const prediction = predictions[next++];
      out.push({ key: `prediction-${prediction.id}`, kind: 'prediction', prediction });
    }
  });
  return out;
}

interface Saved {
  identity: string;
  filter: Filter;
  polls: Poll[];
  predictions: Prediction[];
  predictionOffset: number;
  page: number;
  hasMore: boolean;
  total: number;
  active: number;
  fetchedAt: Map<string, number>;
  at: number;
}
/** The last feed, kept in memory while other pages are open. */
let saved: Saved | null = null;

/** The kept feed, if it is recent, belongs to this person and contains the question being opened. */
export function savedFeed(identity: string, slug?: string): Saved | null {
  if (!saved || saved.identity !== identity || Date.now() - saved.at > KEEP_MS) return null;
  return !slug || saved.polls.some((p) => p.slug === slug) ? saved : null;
}

const sameFilter = (a: Filter, b: Filter) => (a.kind === 'sort' ? b.kind === 'sort' && a.sort === b.sort : b.kind === 'category' && a.slug === b.slug);

/**
 * The slides themselves. Scrolling is left entirely to the browser: while a
 * swipe is moving, nothing is drawn unless it has outrun the slides that are
 * ready. The next slides, media, the address bar, analytics and loading more all wait
 * until the swipe has settled.
 */
export function Feed({
  filter,
  identity,
  ready,
  pinnedSlug,
  onShowAll,
}: {
  filter: Filter;
  /** 'guest' for everyone without an account: a guest's first vote must not reload the feed. */
  identity: string;
  ready: boolean;
  pinnedSlug?: string;
  onShowAll: () => void;
}) {
  const [kept] = useState(() => {
    const s = ready ? savedFeed(identity, pinnedSlug) : null;
    return s && sameFilter(s.filter, filter) ? s : null;
  });
  const [polls, setPolls] = useState<Poll[]>(kept?.polls ?? []);
  const [predictions, setPredictions] = useState<Prediction[]>(kept?.predictions ?? []);
  const [total, setTotal] = useState(kept?.total ?? 0);
  const [hasMore, setHasMore] = useState(kept?.hasMore ?? false);
  const [loading, setLoading] = useState(!kept);
  const [moreFailed, setMoreFailed] = useState(false);
  const [error, setError] = useState('');
  const [pinMissing, setPinMissing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState<Poll | null>(null);
  const [explaining, setExplaining] = useState<string | null>(null);

  const slides = useMemo(() => interleave(polls, predictions), [polls, predictions]);
  const [start] = useState(() => {
    if (!kept) return 0;
    const pinned = pinnedSlug ? slides.findIndex((s) => s.kind === 'poll' && s.poll.slug === pinnedSlug) : -1;
    return pinned >= 0 ? pinned : Math.min(kept.active, Math.max(slides.length - 1, 0));
  });
  /** The slide that the drawn ones surround. */
  const [passing, setPassing] = useState(start);
  /** The slide at rest, which decides what plays, loads and is counted. */
  const [active, setActive] = useState(start);

  const scroller = useRef<HTMLDivElement>(null);
  const pinnedId = useRef<string | null>(null);
  const viewed = useRef(new Set<string>());
  const lastActive = useRef(start);
  const request = useRef(0);
  const page = useRef(kept?.page ?? 1);
  const predictionOffset = useRef(kept?.predictionOffset ?? 0);
  const fetchedAt = useRef(kept?.fetchedAt ?? new Map<string, number>());
  const loadingMore = useRef(false);
  const loadKey = JSON.stringify([identity, filter, pinnedSlug ?? '', attempt]);
  const loadedKey = useRef(kept ? loadKey : '');

  const isDefault = filter.kind === 'sort' && filter.sort === 'latest';
  // Predictions join the default feed and category feeds; the sorted views stay questions only.
  const withPredictions = isDefault || filter.kind === 'category';
  const category = filter.kind === 'category' ? filter.slug : undefined;

  /** One page of questions with the predictions that go between them. */
  async function fetchPage(p: number) {
    const [feed, open] = await Promise.all([
      fetchFeed({ page: p, category, sort: filter.kind === 'sort' ? filter.sort : 'latest', exclude: isDefault ? pinnedId.current : null }),
      withPredictions && predictionOffset.current >= 0
        ? fetchPredictions('open', PREDICTION_PAGE, predictionOffset.current, category ?? null).catch(() => null)
        : null,
    ]);
    return { feed, open };
  }

  // Load the feed when the filter, the question being opened or the account changes.
  useEffect(() => {
    if (!ready || loadedKey.current === loadKey) return;
    loadedKey.current = loadKey;
    const id = ++request.current;
    setLoading(true);
    setError('');
    setMoreFailed(false);
    setPinMissing(false);
    predictionOffset.current = 0;
    (async () => {
      const pinned = pinnedSlug && isDefault ? await fetchPoll(pinnedSlug).catch(() => null) : null;
      if (id !== request.current) return;
      pinnedId.current = pinned?.id ?? null;
      const { feed, open } = await fetchPage(1);
      if (id !== request.current) return;
      const list = pinned ? [pinned, ...feed.polls] : feed.polls;
      predictionOffset.current = open && open.length < PREDICTION_PAGE ? -1 : (open?.length ?? 0);
      page.current = 1;
      lastActive.current = 0;
      const now = Date.now();
      list.forEach((p) => fetchedAt.current.set(p.id, now));
      scroller.current?.scrollTo({ top: 0 });
      setPinMissing(!!pinnedSlug && isDefault && !pinned);
      setPredictions(open ?? []);
      setPolls(list);
      setTotal(feed.total + (pinned ? 1 : 0));
      setHasMore(feed.hasMore);
      setPassing(0);
      setActive(0);
    })()
      .catch((err) => id === request.current && setError(friendlyError(err)))
      .finally(() => id === request.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey, ready]);

  async function loadMore() {
    if (loadingMore.current || !hasMore || moreFailed || loading) return;
    loadingMore.current = true;
    const id = request.current;
    try {
      const { feed, open } = await fetchPage(page.current + 1);
      if (id !== request.current) return;
      page.current += 1;
      if (open) predictionOffset.current = open.length < PREDICTION_PAGE ? -1 : predictionOffset.current + open.length;
      const now = Date.now();
      feed.polls.forEach((p) => fetchedAt.current.set(p.id, now));
      // New slides are only ever added below, and drawn when there is time.
      startTransition(() => {
        setPredictions((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return open?.length ? [...prev, ...open.filter((p) => !seen.has(p.id))] : prev;
        });
        setPolls((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...feed.polls.filter((p) => !seen.has(p.id))];
        });
        setHasMore(feed.hasMore);
      });
    } catch {
      // Stop here instead of retrying in a loop; the closing card offers a retry.
      if (id === request.current) setMoreFailed(true);
    } finally {
      loadingMore.current = false;
    }
  }

  // Coming back to a kept feed: start on the slide that was open.
  useLayoutEffect(() => {
    const root = scroller.current;
    if (root && start > 0) root.scrollTop = start * root.clientHeight;
  }, [start]);

  // Keep the feed for when this page opens again.
  const latest = useRef<Saved | null>(null);
  latest.current = loading || error || !polls.length ? null : { identity, filter, polls, predictions, predictionOffset: predictionOffset.current, page: page.current, hasMore, total, active, fetchedAt: fetchedAt.current, at: 0 };
  useEffect(
    () => () => {
      if (latest.current) saved = { ...latest.current, at: Date.now() };
    },
    [],
  );

  // Follow the scroll position. Nothing here can block or cancel a scroll.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    let timer = 0;
    let drawn = -1;
    let idle = 0;
    const at = () => Math.round(root.scrollTop / Math.max(root.clientHeight, 1));
    const draw = () => {
      drawn = at();
      startTransition(() => setPassing(drawn));
    };
    // Safari has no idle callback: a short wait does the same job.
    const later = window.requestIdleCallback ? () => window.requestIdleCallback(draw, { timeout: 500 }) : () => window.setTimeout(draw, 120);
    const cancel = () => (window.cancelIdleCallback ? window.cancelIdleCallback(idle) : window.clearTimeout(idle));
    const settle = () => {
      window.clearTimeout(timer);
      setActive(at());
      cancel();
      idle = later();
    };
    const onScroll = () => {
      // A new slide's first layout is the costliest step in the feed, so it
      // waits for the rest after a swipe. The neighbours are ready by then.
      cancel();
      if (Math.abs(at() - drawn) > 1) draw();
      // For browsers without the scrollend event.
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 160);
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    root.addEventListener('scrollend', settle);
    return () => {
      window.clearTimeout(timer);
      cancel();
      root.removeEventListener('scroll', onScroll);
      root.removeEventListener('scrollend', settle);
    };
  }, []);

  const patch = useCallback((id: string, change: Partial<Poll>) => {
    setPolls((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)));
  }, []);

  const current = loading ? undefined : slides[active];
  const currentKey = current?.key;

  // A slide came to rest: address bar, view count, fresh results.
  useEffect(() => {
    if (!current) return;
    if (active !== lastActive.current) {
      track('poll_swiped', undefined, { direction: active > lastActive.current ? 'next' : 'previous' });
      lastActive.current = active;
    }
    if (current.kind === 'prediction') {
      window.history.replaceState(window.history.state, '', `/predict/${current.prediction.slug}`);
      return;
    }
    const { poll } = current;
    // The share flag is already remembered for the session, so the URL stays clean for copying.
    window.history.replaceState(window.history.state, '', `/p/${poll.slug}`);
    if (!viewed.current.has(poll.id)) {
      viewed.current.add(poll.id);
      trackView(poll.id, !!poll.results);
    }
    if (poll.results && Date.now() - (fetchedAt.current.get(poll.id) ?? 0) > FRESH_MS) {
      fetchedAt.current.set(poll.id, Date.now());
      // Newer numbers replace the old ones in place; the slide keeps its side and position.
      fetchPoll(poll.slug).then(
        (fresh) => fresh && patch(poll.id, fresh),
        () => {},
      );
    }
    // Only when another slide comes to rest, not when this one changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey, active]);

  useEffect(() => {
    if (!loading && active >= slides.length - 5) void loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, slides.length, loading, hasMore, moreFailed]);

  const go = useCallback((index: number) => {
    const root = scroller.current;
    root?.scrollTo({ top: Math.max(0, index) * root.clientHeight, behavior: 'smooth' });
  }, []);

  const lastIndex = slides.length; // the closing card sits after the last slide
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialogOpen() || (e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        go(Math.min(active + 1, lastIndex));
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        go(active - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, go, lastIndex]);

  const vote = useCallback(async (poll: Poll, optionId: string) => {
    const updated = await castVote(poll.id, optionId);
    fetchedAt.current.set(poll.id, Date.now());
    setPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }, []);
  const like = useCallback(
    async (poll: Poll) => {
      const r = await setLike(poll.id, !poll.liked);
      patch(poll.id, { liked: r.liked, likeCount: r.likeCount });
    },
    [patch],
  );
  const save = useCallback(
    async (poll: Poll) => {
      patch(poll.id, { saved: await setSaved(poll.id, !poll.saved) });
    },
    [patch],
  );
  const explain = useCallback((poll: Poll) => setExplaining(poll.id), []);
  const updatePrediction = useCallback((next: Prediction) => {
    setPredictions((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  }, []);
  const refreshPrediction = useCallback(
    (slug: string) => {
      fetchPrediction(slug).then(
        (p) => p && updatePrediction(p),
        () => {},
      );
    },
    [updatePrediction],
  );

  // Stays the same while pages load, so drawn slides are not drawn again for it.
  const shownTotal = hasMore ? total + (withPredictions && predictions.length ? Math.floor(total / PREDICTION_EVERY) : 0) : slides.length;
  const showing = !loading && !error;
  const explained = explaining ? polls.find((p) => p.id === explaining) : null;
  const stage = (i: number): Stage => (i === active ? 'on' : Math.abs(i - active) === 1 ? 'near' : 'far');

  return (
    <>
      {showing && polls.length > 0 && (
        <div aria-hidden className="absolute inset-x-0 top-0 z-30 h-[3px] bg-ink-700/60">
          <div className="h-full origin-left bg-brand-500 transition-transform duration-300" style={{ transform: `scaleX(${Math.min(1, (active + 1) / Math.max(shownTotal, 1))})` }} />
        </div>
      )}

      <div
        ref={scroller}
        data-feed
        className="no-scrollbar h-full touch-pan-y snap-y snap-mandatory overflow-y-auto overflow-x-hidden overscroll-y-contain bg-forest text-[#fff] [overflow-anchor:none] lg:bg-transparent lg:text-cocoa"
      >
        {loading && (
          <div className="grid h-full place-items-center px-6">
            <div className="w-full max-w-[460px] animate-pulse">
              <div className="h-6 w-24 rounded-full bg-[#fff]/15 lg:bg-ink-700" />
              <div className="mt-5 h-8 w-full rounded-lg bg-[#fff]/15 lg:bg-ink-700" />
              <div className="mt-2 h-8 w-2/3 rounded-lg bg-[#fff]/15 lg:bg-ink-700" />
              {[0, 1, 2].map((i) => (
                <div key={i} className="mt-3 h-[54px] rounded-full bg-[#fff]/10 lg:bg-ink-700/60" />
              ))}
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="grid h-full place-items-center px-6 text-center">
            <div>
              <p className="font-display text-xl font-bold">We couldn't load questions</p>
              <p className="mt-2 text-sm text-[#fff]/75 lg:text-ink-300">{error}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-5 rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold text-cocoa hover:bg-brand-600">
                Try again
              </button>
            </div>
          </div>
        )}

        {showing &&
          slides.map((slide, i) => (
            <section key={slide.key} data-index={i} className="feed-slide relative h-full snap-start snap-always lg:pb-6 lg:pt-28">
              {i === 0 && pinMissing && (
                <p className="absolute inset-x-5 top-[128px] z-10 rounded-xl bg-black/80 px-3 py-2 text-sm text-[#fff] lg:left-1/2 lg:top-32 lg:w-[400px] lg:-translate-x-1/2">
                  That question is no longer available. Here is what people are voting on now.
                </p>
              )}
              {Math.abs(i - passing) > WINDOW && Math.abs(i - active) > 1 ? (
                // Far from the screen: an empty frame keeps the scroll position without the cost of the slide.
                <div aria-hidden className={`h-full w-full lg:mx-auto lg:max-w-[440px] lg:rounded-[32px] ${slide.kind === 'poll' ? 'bg-forest' : 'bg-lagoon-deep'}`} />
              ) : slide.kind === 'poll' ? (
                <FeedCard poll={slide.poll} stage={stage(i)} onVote={vote} onShare={setSharing} onLike={like} onSave={save} onPov={explain} onGo={go} index={i} total={shownTotal} />
              ) : (
                <PredictionSlide p={slide.prediction} onUpdate={updatePrediction} onRefresh={refreshPrediction} onGo={go} index={i} total={shownTotal} />
              )}
            </section>
          ))}

        {showing && (
          <section data-index={slides.length} className="grid h-full snap-start place-items-center px-6 pb-[76px] pt-[124px] text-center lg:pb-8 lg:pt-28">
            {moreFailed ? (
              <div>
                <p className="font-display text-xl font-bold">Couldn't load more questions</p>
                <button type="button" onClick={() => setMoreFailed(false)} className="mt-4 rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold text-cocoa hover:bg-brand-600">
                  Try again
                </button>
              </div>
            ) : hasMore ? (
              <p className="text-sm text-[#fff]/75 lg:text-ink-300">Loading more questions…</p>
            ) : (
              <div>
                <p className="font-display text-2xl font-bold">{polls.length ? "You're all caught up" : 'No questions here yet'}</p>
                <p className="mt-2 text-sm text-[#fff]/75 lg:text-ink-300">{polls.length ? 'New questions are added every day.' : 'Try another category while we add more.'}</p>
                <div className="mt-5 flex justify-center gap-2.5">
                  {polls.length > 0 && (
                    <button type="button" onClick={() => go(0)} className="rounded-2xl border border-[#fff]/40 px-5 py-3 text-sm font-semibold hover:bg-[#fff]/10 lg:border-ink-600 lg:hover:bg-ink-700">
                      Back to top
                    </button>
                  )}
                  {!isDefault && (
                    <button type="button" onClick={onShowAll} className="rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold text-cocoa hover:bg-brand-600">
                      See all questions
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {showing && polls.length > 0 && (
        <div className="absolute bottom-8 right-6 z-20 hidden flex-col gap-2 lg:flex">
          <button type="button" aria-label="Previous question" disabled={active === 0} onClick={() => go(active - 1)} className="rounded-full border border-ink-600 bg-ink-800 p-3 text-cocoa hover:bg-ink-700 disabled:opacity-30">
            <ChevronUp size={20} />
          </button>
          <button type="button" aria-label="Next question" disabled={active >= lastIndex} onClick={() => go(active + 1)} className="rounded-full border border-ink-600 bg-ink-800 p-3 text-cocoa hover:bg-ink-700 disabled:opacity-30">
            <ChevronDown size={20} />
          </button>
        </div>
      )}

      {sharing && <ShareSheet poll={polls.find((p) => p.id === sharing.id) ?? sharing} onClose={() => setSharing(null)} />}
      {explained && <PovSheet poll={explained} onClose={() => setExplaining(null)} onChanged={(next) => patch(next.id, next)} />}
    </>
  );
}
