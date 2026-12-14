import { ArrowRight, Flame, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { castVote, fetchCategories, fetchFeed } from '../lib/data';
import { votesLabel } from '../lib/util';
import { brand } from '../brand';
import { categoryIcon } from '../components/CategoryArt';
import { PollCard } from '../components/PollCard';
import { ShareSheet } from '../components/ShareSheet';
import { BrandMark } from '../components/Shell';
import { useAuth } from '../lib/auth';
import type { Category, Poll } from '../types';

const FEATURED = 6;

export function HomePage() {
  const navigate = useNavigate();
  const { user, ready } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState<Poll | null>(null);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    if (!ready) return;
    fetchFeed({ sort: 'trending' })
      .then((r) => setPolls(r.polls))
      .catch(() => setFailed(true));
  }, [ready, user?.id]);

  const vote = useCallback(async (poll: Poll, optionId: string) => {
    const updated = await castVote(poll.id, optionId);
    setPolls((prev) => prev?.map((p) => (p.id === updated.id ? updated : p)) ?? prev);
  }, []);

  // Lead with a question the visitor has not answered yet, so the first tap is a
  // vote. The choice is made once: after they vote, the same card shows the result.
  const [heroId, setHeroId] = useState<string | null>(null);
  useEffect(() => {
    if (polls && !heroId) setHeroId((polls.find((p) => !p.myVote && !p.closed) ?? polls[0])?.id ?? null);
  }, [polls, heroId]);
  const hero = polls?.find((p) => p.id === heroId) ?? null;
  const featured = polls?.filter((p) => p.id !== heroId).slice(0, FEATURED) ?? [];

  const navLink = 'rounded-full px-3 py-2 text-sm font-medium text-cocoa/85 hover:bg-ink-700 hover:text-cocoa';

  return (
    <div className="site-bg h-dvh overflow-y-auto text-cocoa">
      <header className="sticky top-0 z-30 border-b border-ink-600 bg-ink-900/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-5">
          <BrandMark />
          <nav className="flex items-center gap-0.5" aria-label="Main">
            <Link to="/explore" className={`${navLink} hidden sm:block`}>Explore</Link>
            <a href="#categories" className={`${navLink} hidden sm:block`}>Categories</a>
            <Link to="/explore" aria-label="Search" className="rounded-full p-2.5 text-cocoa/85 hover:bg-ink-700 hover:text-cocoa">
              <Search size={19} />
            </Link>
            <Link to="/profile" className="ml-1 rounded-full border border-ink-600 px-4 py-2 text-sm font-semibold hover:bg-ink-700">
              {user && !user.isAnonymous ? 'Profile' : 'Sign in'}
            </Link>
          </nav>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-14 pt-10 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pb-20 lg:pt-16">
        <div>
          <h1 className="font-display text-[44px] font-extrabold leading-[1.05] tracking-tight sm:text-6xl lg:text-[68px]">
            See Where
            <br />
            You <span className="text-brand-400">Stand</span>
            <span className="text-teal-600">.</span>
          </h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-300">{brand.hero}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/feed" className="flex items-center gap-2 rounded-2xl bg-brand-500 px-6 py-3.5 text-[15px] font-semibold hover:bg-brand-600">
              Explore Questions <ArrowRight size={18} />
            </Link>
            <Link to="/feed?sort=trending" className="flex items-center gap-2 rounded-2xl border border-ink-600 px-6 py-3.5 text-[15px] font-semibold hover:bg-ink-700">
              <Flame size={18} className="text-brand-300" /> See What's Trending
            </Link>
          </div>
        </div>

        <div className="relative">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-brand-300">
            <span className="h-2 w-2 rounded-full bg-brand-500" /> Aaj ka sawaal!
          </p>
          <div className="relative min-h-[320px] overflow-hidden rounded-3xl border border-ink-600 bg-ink-800 p-5 sm:p-7">
            {hero ? (
              <PollCard poll={hero} onVote={vote} onShare={setSharing} onNext={() => navigate('/feed')} />
            ) : failed ? (
              <div className="grid min-h-[270px] place-items-center text-center">
                <div>
                  <p className="font-display text-lg font-bold">We couldn't load today's question</p>
                  <p className="mt-1 text-sm text-ink-300">Check your connection and reload the page.</p>
                </div>
              </div>
            ) : polls && polls.length === 0 ? (
              <div className="grid min-h-[270px] place-items-center text-center text-sm text-ink-300">New questions are on the way. Check back soon.</div>
            ) : (
              <div className="animate-pulse">
                <div className="h-6 w-28 rounded-full bg-ink-700" />
                <div className="mt-5 h-8 w-full rounded-lg bg-ink-700" />
                <div className="mt-2 h-8 w-2/3 rounded-lg bg-ink-700" />
                {[0, 1, 2].map((i) => (
                  <div key={i} className="mt-3 h-[54px] rounded-2xl bg-ink-700/60" />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {featured.length > 0 && (
        <section className="border-t border-ink-600 bg-ink-950/40">
          <div className="mx-auto max-w-6xl px-5 py-14">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">What's Everyone Talking About?</h2>
            <p className="mt-2 text-ink-300">{brand.message}</p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((p) => (
                <li key={p.id}>
                  <a
                    href={`/p/${p.slug}`}
                    className="group flex h-full flex-col rounded-3xl border border-ink-600 bg-ink-800 p-5 transition-colors hover:border-brand-400"
                  >
                    <span className="text-xs font-semibold text-ink-300">{p.categoryName}</span>
                    <span className="mt-2 font-display text-xl font-bold leading-snug">{p.question}</span>
                    <span className="mt-4 flex flex-wrap gap-2">
                      {p.options.map((o) => (
                        <span key={o.id} className="rounded-full bg-white px-3 py-1.5 text-sm text-cocoa/90">
                          {o.label}
                        </span>
                      ))}
                    </span>
                    <span className="mt-auto flex items-center justify-between pt-5">
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-brand-300 group-hover:text-cocoa">
                        {p.myVote ? 'See Results' : 'Vote & See Results'} <ArrowRight size={16} />
                      </span>
                      <span className="text-xs text-ink-300">
                        {votesLabel(p.totalVotes)}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {categories.length > 0 && (
        <section id="categories" className="scroll-mt-20 border-t border-ink-600">
          <div className="mx-auto max-w-6xl px-5 py-14">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Pick your topic</h2>
            <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {categories.map((c) => {
                const { icon: Icon, color } = categoryIcon(c.slug);
                return (
                  <li key={c.slug}>
                    <a
                      href={`/feed?category=${encodeURIComponent(c.slug)}`}
                      className="flex items-center gap-3 rounded-2xl border border-ink-600 bg-white px-4 py-4 font-semibold transition-colors hover:border-brand-400"
                    >
                      <Icon size={22} style={{ color }} className="shrink-0" />
                      <span className="leading-snug">{c.name}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      <footer className="border-t border-ink-600">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <BrandMark />
            <p className="mt-3 text-sm text-ink-300">{brand.supporting}</p>
          </div>
          <p className="max-w-xs text-xs leading-relaxed text-ink-300/80">{brand.disclaimer}</p>
        </div>
      </footer>

      {sharing && <ShareSheet poll={sharing} onClose={() => setSharing(null)} />}
    </div>
  );
}
