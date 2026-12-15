import { Flame, Hash, MessageSquareQuote, Search, Sparkles, Target, Trophy, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCategories, fetchFeed } from '../lib/data';
import { searchSite, type SiteSearch } from '../lib/play';
import { formatCount, friendlyError, votesLabel } from '../lib/util';
import { Shell } from '../components/Shell';
import type { Category, FeedSort, Poll } from '../types';

const tabs: { sort: FeedSort; label: string; icon: typeof Flame }[] = [
  { sort: 'trending', label: 'Trending', icon: Flame },
  { sort: 'popular', label: 'Most voted', icon: Trophy },
  { sort: 'newest', label: 'Newest', icon: Sparkles },
  { sort: 'discussed', label: 'Most discussed', icon: MessageSquareQuote },
];

export function PollRow({ p, extra }: { p: Poll; extra?: React.ReactNode }) {
  return (
    <li>
      <a href={`/p/${p.slug}`} className="block rounded-2xl border border-ink-600 bg-white px-4 py-3.5 transition-colors hover:border-brand-400">
        <p className="flex flex-wrap items-center gap-2 text-xs text-ink-300">
          {p.categoryName && <span className="font-semibold text-teal-700">{p.categoryName}</span>}
          {p.sponsored && <span className="rounded-full bg-[#FFC83D] px-2 py-0.5 font-semibold text-cocoa">Sponsored</span>}
          {p.myVote && <span className="font-semibold text-brand-400">Voted</span>}
        </p>
        <p className="mt-1 font-medium leading-snug text-cocoa">{p.question}</p>
        <p className="mt-1 text-xs text-ink-300">
          {votesLabel(p.totalVotes)}
          {p.povCount > 0 && ` · ${formatCount(p.povCount)} ${p.povCount === 1 ? 'reason' : 'reasons'} shared`}
          {extra}
        </p>
      </a>
    </li>
  );
}

export function ExplorePage() {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FeedSort>('trending');
  const [category, setCategory] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [list, setList] = useState<Poll[] | null>(null);
  const [listError, setListError] = useState('');
  const [results, setResults] = useState<{ polls: Poll[]; site: SiteSearch } | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setList(null);
    setListError('');
    fetchFeed({ sort: tab, category: category ?? undefined })
      .then((r) => alive && setList(r.polls))
      .catch((err) => alive && setListError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [tab, category]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setError('');
      setSearching(false);
      return;
    }
    setSearching(true);
    let alive = true;
    const timer = setTimeout(() => {
      Promise.all([fetchFeed({ search: q, sort: 'popular' }), searchSite(q)])
        .then(([feed, site]) => {
          if (!alive) return;
          setResults({ polls: feed.polls, site });
          setError('');
        })
        .catch((err) => alive && setError(friendlyError(err)))
        .finally(() => alive && setSearching(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const chip = (on: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? 'bg-cocoa text-ink-900' : 'bg-ink-700 text-cocoa hover:bg-ink-600'}`;
  const nothingFound = results && results.polls.length === 0 && results.site.categories.length === 0 && results.site.predictions.length === 0;

  return (
    <Shell>
      <div className="h-full overflow-y-auto px-5 pb-24 pt-6 lg:pb-10">
        <div className="mx-auto max-w-xl">
          <h1 className="font-display text-2xl font-bold">Explore</h1>
          <label className="mt-4 flex items-center gap-2.5 rounded-2xl border border-ink-600 bg-white px-4 focus-within:border-brand-400">
            <Search size={18} className="shrink-0 text-ink-300" />
            <input
              type="search"
              value={query}
              maxLength={80}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search questions, topics and predictions"
              aria-label="Search questions, topics and predictions"
              className="w-full bg-transparent py-3.5 text-[16px] text-cocoa placeholder:text-ink-300 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="rounded-full p-1 text-ink-300 hover:text-cocoa">
                <X size={18} />
              </button>
            )}
          </label>

          {query.trim().length >= 2 ? (
            <section className="mt-6" aria-live="polite">
              {error && <p className="text-sm text-red-700">{error}</p>}
              {!error && searching && !results && <p className="text-sm text-ink-300">Searching…</p>}
              {!error && nothingFound && (
                <div className="rounded-2xl border border-ink-600 bg-white p-4">
                  <p className="text-sm">Nothing matches “{query.trim()}”. Try a shorter word, or browse a topic:</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {categories.slice(0, 8).map((c) => (
                      <button
                        key={c.slug}
                        type="button"
                        onClick={() => {
                          setQuery('');
                          setCategory(c.slug);
                        }}
                        className={chip(false)}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!error && results && results.site.categories.length > 0 && (
                <div className="mb-5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-300">Topics</h2>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {results.site.categories.map((c) => (
                      <a key={c.slug} href={`/?category=${c.slug}`} className="flex items-center gap-1 rounded-full bg-ink-700 px-3.5 py-1.5 text-sm font-medium hover:bg-ink-600">
                        <Hash size={14} /> {c.name}
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {!error && results && results.polls.length > 0 && (
                <div className="mb-5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-300">Questions</h2>
                  <ul className="mt-2 flex flex-col gap-2">
                    {results.polls.map((p) => (
                      <PollRow key={p.id} p={p} />
                    ))}
                  </ul>
                </div>
              )}
              {!error && results && results.site.predictions.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-300">Predictions</h2>
                  <ul className="mt-2 flex flex-col gap-2">
                    {results.site.predictions.map((p) => (
                      <li key={p.slug}>
                        <Link to={`/predict/${p.slug}`} className="flex items-start gap-3 rounded-2xl border border-ink-600 bg-white px-4 py-3.5 hover:border-brand-400">
                          <Target size={18} className="mt-0.5 shrink-0 text-brand-400" />
                          <span>
                            <span className="block font-medium leading-snug">{p.question}</span>
                            <span className="mt-1 block text-xs text-ink-300">{p.status === 'open' ? 'Open for predictions' : 'Result announced'}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ) : (
            <>
              <div role="tablist" aria-label="Sort questions" className="no-scrollbar -mx-5 mt-5 flex gap-2 overflow-x-auto px-5">
                {tabs.map(({ sort, label, icon: Icon }) => (
                  <button key={sort} type="button" role="tab" aria-selected={tab === sort} onClick={() => setTab(sort)} className={`${chip(tab === sort)} flex items-center gap-1.5`}>
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
              <div className="no-scrollbar -mx-5 mt-2.5 flex gap-2 overflow-x-auto px-5">
                <button type="button" onClick={() => setCategory(null)} className={chip(category === null)}>
                  All topics
                </button>
                {categories.map((c) => (
                  <button key={c.slug} type="button" onClick={() => setCategory(c.slug)} className={chip(category === c.slug)}>
                    {c.name}
                  </button>
                ))}
              </div>

              <section className="mt-5">
                {listError && <p className="text-sm text-red-700">{listError}</p>}
                {!list && !listError && <p className="text-sm text-ink-300">Loading…</p>}
                {list && list.length === 0 && <p className="text-sm text-ink-300">No open questions here yet. Try another topic.</p>}
                {list && list.length > 0 && (
                  <ul className="flex flex-col gap-2">
                    {list.map((p) => (
                      <PollRow key={p.id} p={p} />
                    ))}
                  </ul>
                )}
                {list && list.length > 0 && (
                  <a
                    href={category ? `/?category=${category}` : `/?sort=${tab === 'popular' || tab === 'trending' || tab === 'newest' || tab === 'discussed' ? tab : 'latest'}`}
                    className="mt-4 block rounded-2xl bg-brand-500 px-4 py-3 text-center text-sm font-semibold text-cocoa hover:bg-brand-600"
                  >
                    Play these in the feed
                  </a>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
}
