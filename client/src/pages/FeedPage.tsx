import { Flame, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { brand } from '../brand';
import { Feed, savedFeed, type Filter } from '../components/Feed';
import { NotificationBell, useUnreadCount } from '../components/NotificationBell';
import { BrandMark, Shell } from '../components/Shell';
import { useAuth } from '../lib/auth';
import { fetchCategories, fetchHighlights } from '../lib/data';
import { votesLabel } from '../lib/util';
import type { Category, FeedSort, Highlights, PollBrief } from '../types';

/** The home page links here with ?category= or ?sort= to open a filtered feed. */
function filterFromUrl(): Filter | null {
  const params = new URLSearchParams(window.location.search);
  const category = params.get('category');
  if (category) return { kind: 'category', slug: category };
  const sort = params.get('sort');
  return sort === 'trending' || sort === 'popular' || sort === 'newest' || sort === 'discussed' ? { kind: 'sort', sort } : null;
}
const everything: Filter = { kind: 'sort', sort: 'latest' };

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

/** The feed's frame: filters on top, highlights beside it. The slides are in components/Feed. */
export function FeedPage() {
  const { slug: pinnedSlug } = useParams();
  const { user, ready } = useAuth();
  // Guests share one identity here: getting a guest session with the first vote changes nothing on screen.
  const identity = user && !user.isAnonymous ? user.id : 'guest';
  const [categories, setCategories] = useState<Category[]>([]);
  const [highlights, setHighlights] = useState<Highlights | null>(null);
  const [filter, setFilter] = useState<Filter>(() => filterFromUrl() ?? (ready ? savedFeed(identity, pinnedSlug)?.filter : null) ?? everything);
  const unread = useUnreadCount();

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
    fetchHighlights().then(setHighlights).catch(() => {});
  }, []);

  const pick = (next: Filter) => {
    setFilter(next);
    window.history.replaceState(window.history.state, '', '/');
  };
  const chip = (on: boolean) =>
    `shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
      on ? 'bg-[#fff] text-cocoa lg:bg-cocoa lg:text-ink-900' : 'bg-black/55 text-[#fff] hover:bg-black/70 lg:bg-ink-700 lg:text-cocoa lg:hover:bg-ink-600'
    }`;

  const aside = useMemo(
    () =>
      // The column is there from the start, so the slides do not move sideways when its data arrives.
      !highlights ? <span className="sr-only">Loading highlights</span> : (
        <>
          <HighlightList title="Trending now" items={highlights.trending} icon={<Flame size={13} className="text-brand-300" />} />
          {highlights.mostDivided && <HighlightList title="Most divided" items={[highlights.mostDivided]} />}
          <HighlightList title="Most voted" items={highlights.popular} />
          <p className="text-xs leading-relaxed text-ink-300/80">{brand.disclaimer}</p>
        </>
      ),
    [highlights],
  );

  return (
    <Shell aside={aside} immersive>
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/65 to-transparent pb-4 lg:from-ink-900 lg:via-ink-900/95">
        <div className="flex h-16 items-center [&>*]:pointer-events-auto justify-between px-4 pt-1 lg:hidden">
          <BrandMark tone="light" tagline />
          <div className="flex items-center gap-2">
            <Link to="/explore" aria-label="Search" className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-[#fff] hover:bg-black/70">
              <Search size={20} />
            </Link>
            <NotificationBell unread={unread} className="grid h-11 w-11 place-items-center rounded-full bg-black/50 text-[#fff] hover:bg-black/70" />
          </div>
        </div>
        <div className="no-scrollbar pointer-events-auto flex gap-2 overflow-x-auto overscroll-x-contain px-4 lg:flex-wrap lg:justify-center lg:overflow-visible lg:pt-5">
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

      <Feed filter={filter} identity={identity} ready={ready} pinnedSlug={pinnedSlug} onShowAll={() => pick(everything)} />
    </Shell>
  );
}
