import { ChevronDown, ChevronUp, Flame, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { castVote, fetchCategories, fetchFeed, fetchHighlights, fetchPoll, trackView } from '../lib/data';
import { track } from '../lib/track';
import { friendlyError, votesLabel } from '../lib/util';
import { brand } from '../brand';
import { FeedCard } from '../components/FeedCard';
import { PovSheet } from '../components/PovSheet';
import { ShareSheet } from '../components/ShareSheet';
import { fetchPrediction, fetchPredictions, setLike, setSaved } from '../lib/play';
import { PredictionSlide } from '../components/slides/PredictionSlide';
import { hasPredicted } from '../components/predict/PredictionPlay';
import { BrandMark, Shell } from '../components/Shell';
import { NotificationBell, useUnreadCount } from '../components/NotificationBell';
import { useAuth } from '../lib/auth';
import type { Category, FeedSort, Highlights, Poll, PollBrief, Prediction } from '../types';

type Filter = { kind: 'sort'; sort: FeedSort } | { kind: 'category'; slug: string };
type Slide = { kind: 'poll'; poll: Poll } | { kind: 'prediction'; prediction: Prediction };

/** A prediction slide follows every this many questions. */
const PREDICTION_EVERY = 4;
/** Slides this far from the one on screen render in full; the rest are empty frames of the same size. */
const WINDOW = 2;

/** Questions with an open prediction after every few, in a stable order. */
function interleave(polls: Poll[], predictions: Prediction[]): Slide[] {
  const out: Slide[] = [];
  let next = 0;
  polls.forEach((poll, i) => {
    out.push({ kind: 'poll', poll });
    if ((i + 1) % PREDICTION_EVERY === 0 && next < predictions.length) out.push({ kind: 'prediction', prediction: predictions[next++] });
  });
  return out;
}

/** The home page links here with ?category= or ?sort= to open a filtered feed. */
function initialFilter(): Filter {
  const params = new URLSearchParams(window.location.search);
  const category = params.get('category');
  if (category) return { kind: 'category', slug: category };
  const sort = params.get('sort');
  return { kind: 'sort', sort: sort === 'trending' || sort === 'popular' || sort === 'newest' || sort === 'discussed' ? sort : 'latest' };
}

const sortChips: { sort: FeedSort; label: string }[] = [
  { sort: 'latest', label: 'For you' },
  { sort: 'trending', label: 'Trending' },
  { sort: 'popular', label: 'Popular' },
];

function HighlightList({ title, items, icon }: { title: string; items: PollBrief[]; icon?: React.ReactNode }) {
  if (items.length === 0) return null;
  return (
    <section className="mb-7">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-300">
        {icon}
        {title}
      </h3>
      <ul className="mt-2.5 flex flex-col gap-1">
        {items.map((p) => (
          <li key={p.slug}>
            {/* A full page load keeps the feed logic simple: the poll opens first, the feed follows. */}
            <a href={`/p/${p.slug}`} className="block rounded-xl px-3 py-2.5 hover:bg-ink-700/60">
              <p className="text-sm font-medium leading-snug text-cocoa">{p.question}</p>
              <p className="mt-0.5 text-xs text-ink-300">{votesLabel(p.totalVotes)}</p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FeedPage() {
  const { slug: pinnedSlug } = useParams();
  const { user, ready } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [highlights, setHighlights] = useState<Highlights | null>(null);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [total, setTotal] = useState(0);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const [error, setError] = useState('');
  const [pinMissing, setPinMissing] = useState(false);
  const [active, setActive] = useState(0);
  const [sharing, setSharing] = useState<Poll | null>(null);
  const [explaining, setExplaining] = useState<Poll | null>(null);
  const unread = useUnreadCount();

  const scroller = useRef<HTMLDivElement>(null);
  const pinnedId = useRef<string | null>(null);
  const viewed = useRef(new Set<string>());
  const lastActive = useRef(0);
  const request = useRef(0);

  const isDefault = filter.kind === 'sort' && filter.sort === 'latest';

  const loadPage = useCallback(
    (p: number) =>
      fetchFeed({
        page: p,
        category: filter.kind === 'category' ? filter.slug : undefined,
        sort: filter.kind === 'sort' ? filter.sort : 'latest',
        exclude: isDefault ? pinnedId.current : null,
      }),
    [filter, isDefault],
  );

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
    fetchHighlights().then(setHighlights).catch(() => {});
  }, []);

  // (Re)load the feed when the filter or the signed-in user changes.
  useEffect(() => {
    if (!ready) return;
    const id = ++request.current;
    setLoading(true);
    setError('');
    setMoreFailed(false);
    (async () => {
      let pinned: Poll | null = null;
      if (pinnedSlug && isDefault) {
        pinned = await fetchPoll(pinnedSlug).catch(() => null);
        if (!pinned) setPinMissing(true);
      }
      pinnedId.current = pinned?.id ?? null;
      // Predictions join the default feed and category feeds; the sorted views stay questions only.
      const withPredictions = isDefault || filter.kind === 'category';
      const [feed, open] = await Promise.all([
        loadPage(1),
        withPredictions ? fetchPredictions('open').catch(() => [] as Prediction[]) : Promise.resolve([] as Prediction[]),
      ]);
      if (id !== request.current) return;
      setPredictions(open.filter((pr) => !hasPredicted(pr) && (filter.kind !== 'category' || pr.category?.slug === filter.slug)));
      setPolls(pinned ? [pinned, ...feed.polls] : feed.polls);
      setTotal(feed.total + (pinned ? 1 : 0));
      setHasMore(feed.hasMore);
      setPage(1);
      setActive(0);
      scroller.current?.scrollTo({ top: 0 });
    })()
      .catch((err) => id === request.current && setError(friendlyError(err)))
      .finally(() => id === request.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, user?.id, ready, pinnedSlug]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || moreFailed) return;
    setLoadingMore(true);
    const id = request.current;
    try {
      const feed = await loadPage(page + 1);
      if (id !== request.current) return;
      setPolls((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...feed.polls.filter((p) => !seen.has(p.id))];
      });
      setHasMore(feed.hasMore);
      setPage((p) => p + 1);
    } catch {
      // Stop here instead of retrying in a loop; the closing card offers a retry.
      if (id === request.current) setMoreFailed(true);
    } finally {
      setLoadingMore(false);
    }
  }, [loadPage, hasMore, loadingMore, moreFailed, page]);

  const slides = useMemo(() => interleave(polls, predictions), [polls, predictions]);

  // Track which question is on screen.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [slides.length, hasMore, loading]);

  // Keep the address bar on the current question, count the view, and prefetch.
  useEffect(() => {
    const slide = slides[active];
    const poll = slide?.kind === 'poll' ? slide.poll : null;
    if (slide?.kind === 'prediction') window.history.replaceState(window.history.state, '', `/predict/${slide.prediction.slug}`);
    if (poll) {
      // The share flag is already remembered for the session, so the URL stays clean for copying.
      window.history.replaceState(window.history.state, '', `/p/${poll.slug}`);
      if (!viewed.current.has(poll.id)) {
        viewed.current.add(poll.id);
        trackView(poll.id, !!poll.results);
      }
    }
    if (slide && active !== lastActive.current) {
      track('poll_swiped', undefined, { direction: active > lastActive.current ? 'next' : 'previous' });
      lastActive.current = active;
    }
    if (active >= slides.length - 3) void loadMore();
  }, [active, slides, loadMore]);

  const go = useCallback((index: number) => {
    scroller.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const lastIndex = slides.length; // the closing card sits after the last slide
  const progressTotal = Math.max(total + (slides.length - polls.length), slides.length);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sharing || explaining || (e.target as HTMLElement).closest('input, textarea, select')) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        go(Math.min(active + 1, lastIndex));
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        go(Math.max(active - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, go, lastIndex, sharing, explaining]);

  const patch = useCallback((id: string, change: Partial<Poll>) => {
    setPolls((prev) => prev.map((p) => (p.id === id ? { ...p, ...change } : p)));
  }, []);

  const vote = useCallback(async (poll: Poll, optionId: string) => {
    const updated = await castVote(poll.id, optionId);
    setPolls((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }, []);

  const updatePrediction = useCallback((next: Prediction) => {
    setPredictions((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  }, []);
  const refreshPrediction = useCallback(
    (slug: string) => {
      fetchPrediction(slug).then((p) => p && updatePrediction(p), () => {});
    },
    [updatePrediction],
  );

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

  const pick = (next: Filter) => {
    setFilter(next);
    window.history.replaceState(window.history.state, '', '/');
  };
  const chip = (on: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
      on
        ? 'bg-[#fff] text-cocoa lg:bg-cocoa lg:text-ink-900'
        : 'bg-black/45 text-[#fff] backdrop-blur hover:bg-black/60 lg:bg-ink-700 lg:text-cocoa lg:backdrop-blur-none lg:hover:bg-ink-600'
    }`;

  const aside = highlights && (
    <>
      <HighlightList title="Trending now" items={highlights.trending} icon={<Flame size={13} className="text-brand-300" />} />
      {highlights.mostDivided && <HighlightList title="Most divided" items={[highlights.mostDivided]} />}
      <HighlightList title="Most voted" items={highlights.popular} />
      <p className="text-xs leading-relaxed text-ink-300/80">{brand.disclaimer}</p>
    </>
  );

  return (
    <Shell aside={aside} immersive>
      <header className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/65 to-transparent pb-4 lg:from-ink-900 lg:via-ink-900/95">
        <div className="flex h-16 items-center justify-between px-4 pt-1 lg:hidden">
          <BrandMark tone="light" tagline />
          <div className="flex items-center gap-2">
            <Link to="/explore" aria-label="Search" className="grid h-11 w-11 place-items-center rounded-full bg-black/40 text-[#fff] backdrop-blur hover:bg-black/60">
              <Search size={20} />
            </Link>
            <NotificationBell unread={unread} className="grid h-11 w-11 place-items-center rounded-full bg-black/40 text-[#fff] backdrop-blur hover:bg-black/60" />
          </div>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 lg:flex-wrap lg:justify-center lg:overflow-visible lg:pt-5">
          {sortChips.map((c) => (
            <button key={c.sort} type="button" onClick={() => pick({ kind: 'sort', sort: c.sort })} className={chip(filter.kind === 'sort' && filter.sort === c.sort)}>
              {c.label}
            </button>
          ))}
          {categories.map((c) => (
            <button key={c.slug} type="button" onClick={() => pick({ kind: 'category', slug: c.slug })} className={chip(filter.kind === 'category' && filter.slug === c.slug)}>
              {c.name}
            </button>
          ))}
        </div>
      </header>

      {!loading && !error && polls.length > 0 && (
        <div aria-hidden className="absolute inset-x-0 top-0 z-30 h-[3px] bg-ink-700/60">
          <div
            className="h-full bg-brand-500 transition-[width] duration-300"
            style={{ width: `${Math.min(100, ((active + 1) / progressTotal) * 100)}%` }}
          />
        </div>
      )}

      <div ref={scroller} className="no-scrollbar h-full snap-y snap-mandatory overflow-y-auto overflow-x-hidden overscroll-y-contain bg-cocoa text-[#fff] lg:bg-transparent lg:text-cocoa">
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
              <button type="button" onClick={() => setFilter({ ...filter })} className="mt-5 rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold text-cocoa hover:bg-brand-600">
                Try again
              </button>
            </div>
          </div>
        )}

        {!loading &&
          !error &&
          slides.map((slide, i) => {
            const near = Math.abs(i - active) <= WINDOW;
            const key = slide.kind === 'poll' ? slide.poll.id : `prediction-${slide.prediction.id}`;
            return (
              <section key={key} data-index={i} className="relative h-full snap-start snap-always lg:pb-6 lg:pt-28">
                {i === 0 && pinMissing && (
                  <p className="absolute inset-x-5 top-[128px] z-10 rounded-xl bg-black/65 px-3 py-2 text-sm text-[#fff] backdrop-blur lg:left-1/2 lg:top-32 lg:w-[400px] lg:-translate-x-1/2">
                    That question is no longer available. Here is what people are voting on now.
                  </p>
                )}
                {!near ? (
                  // Far from the screen: an empty frame keeps the scroll position without the cost of the slide.
                  <div aria-hidden className={`h-full w-full lg:mx-auto lg:max-w-[440px] lg:rounded-[32px] ${slide.kind === 'poll' ? 'bg-cocoa' : 'bg-lagoon-deep'}`} />
                ) : slide.kind === 'poll' ? (
                  <FeedCard
                    poll={slide.poll}
                    active={i === active}
                    onVote={vote}
                    onShare={setSharing}
                    onLike={like}
                    onSave={save}
                    onPov={setExplaining}
                    onNext={() => go(i + 1)}
                    progress={{ index: i + 1, total: progressTotal }}
                  />
                ) : (
                  <PredictionSlide
                    p={slide.prediction}
                    onUpdate={updatePrediction}
                    onRefresh={() => refreshPrediction(slide.prediction.slug)}
                    onNext={() => go(i + 1)}
                    progress={{ index: i + 1, total: progressTotal }}
                  />
                )}
              </section>
            );
          })}

        {!loading && !error && (
          <section data-index={slides.length} className="grid h-full snap-start place-items-center px-6 pb-[76px] pt-[124px] text-center lg:pb-8 lg:pt-28">
            {moreFailed ? (
              <div>
                <p className="font-display text-xl font-bold">Couldn't load more questions</p>
                <button type="button" onClick={() => setMoreFailed(false)} className="mt-4 rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold text-cocoa hover:bg-brand-600">
                  Try again
                </button>
              </div>
            ) : hasMore || loadingMore ? (
              <p className="text-sm text-[#fff]/75 lg:text-ink-300">Loading more questions…</p>
            ) : (
              <div>
                <p className="font-display text-2xl font-bold">{polls.length ? "You're all caught up" : 'No questions here yet'}</p>
                <p className="mt-2 text-sm text-[#fff]/75 lg:text-ink-300">
                  {polls.length ? 'New questions are added every day.' : 'Try another category while we add more.'}
                </p>
                <div className="mt-5 flex justify-center gap-2.5">
                  {polls.length > 0 && (
                    <button type="button" onClick={() => go(0)} className="rounded-2xl border border-[#fff]/40 px-5 py-3 text-sm font-semibold hover:bg-[#fff]/10 lg:border-ink-600 lg:hover:bg-ink-700">
                      Back to top
                    </button>
                  )}
                  {!isDefault && (
                    <button type="button" onClick={() => pick({ kind: 'sort', sort: 'latest' })} className="rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold text-cocoa hover:bg-brand-600">
                      See all questions
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </div>

      {!loading && !error && polls.length > 0 && (
        <div className="absolute bottom-8 right-6 z-20 hidden flex-col gap-2 lg:flex">
          <button type="button" aria-label="Previous question" disabled={active === 0} onClick={() => go(active - 1)} className="rounded-full border border-ink-600 bg-ink-800 p-3 text-cocoa hover:bg-ink-700 disabled:opacity-30">
            <ChevronUp size={20} />
          </button>
          <button type="button" aria-label="Next question" disabled={active >= lastIndex} onClick={() => go(active + 1)} className="rounded-full border border-ink-600 bg-ink-800 p-3 text-cocoa hover:bg-ink-700 disabled:opacity-30">
            <ChevronDown size={20} />
          </button>
        </div>
      )}

      {sharing && <ShareSheet poll={sharing} onClose={() => setSharing(null)} />}
      {explaining && (
        <PovSheet
          poll={polls.find((p) => p.id === explaining.id) ?? explaining}
          onClose={() => setExplaining(null)}
          onSubmitted={(id) => setPolls((prev) => prev.map((p) => (p.id === id ? { ...p, hasPov: true, povCount: p.povCount + 1 } : p)))}
        />
      )}
    </Shell>
  );
}
