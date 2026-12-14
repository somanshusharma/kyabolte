import { Flame, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchFeed, fetchHighlights } from '../lib/data';
import { friendlyError, votesLabel } from '../lib/util';
import { Shell } from '../components/Shell';
import type { Highlights, Poll, PollBrief } from '../types';

function Row({ p }: { p: PollBrief }) {
  return (
    <li>
      <a href={`/p/${p.slug}`} className="block rounded-2xl border border-ink-600 bg-white px-4 py-3.5 transition-colors hover:border-brand-400">
        <p className="font-medium leading-snug text-cocoa">{p.question}</p>
        <p className="mt-1 text-xs text-ink-300">
          {votesLabel(p.totalVotes)}
        </p>
      </a>
    </li>
  );
}

function Section({ title, items, icon }: { title: string; items: PollBrief[]; icon?: React.ReactNode }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold">
        {icon}
        {title}
      </h2>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((p) => (
          <Row key={p.slug} p={p} />
        ))}
      </ul>
    </section>
  );
}

export function ExplorePage() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Poll[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [highlights, setHighlights] = useState<Highlights | null>(null);

  useEffect(() => {
    fetchHighlights().then(setHighlights).catch(() => {});
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults(null);
      setError('');
      return;
    }
    setSearching(true);
    const timer = setTimeout(() => {
      fetchFeed({ search: q, sort: 'popular' })
        .then((r) => {
          setResults(r.polls);
          setError('');
        })
        .catch((err) => setError(friendlyError(err)))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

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
              placeholder="Search questions"
              aria-label="Search questions"
              className="w-full bg-transparent py-3.5 text-[16px] text-cocoa placeholder:text-ink-300 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="rounded-full p-1 text-ink-300 hover:text-cocoa">
                <X size={18} />
              </button>
            )}
          </label>

          {query.trim().length >= 2 ? (
            <section className="mt-6">
              {error && <p className="text-sm text-red-700">{error}</p>}
              {!error && searching && !results && <p className="text-sm text-ink-300">Searching…</p>}
              {!error && results && results.length === 0 && (
                <p className="text-sm text-ink-300">No questions match "{query.trim()}". Try a different word.</p>
              )}
              {!error && results && results.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {results.map((p) => (
                    <Row key={p.slug} p={p} />
                  ))}
                </ul>
              )}
            </section>
          ) : (
            highlights && (
              <>
                <Section title="Trending now" items={highlights.trending} icon={<Flame size={18} className="text-brand-300" />} />
                {highlights.mostDivided && <Section title="Most divided question" items={[highlights.mostDivided]} />}
                <Section title="Most voted" items={highlights.popular} />
              </>
            )
          )}
        </div>
      </div>
    </Shell>
  );
}
