import { Check, ExternalLink, FlaskConical, Lightbulb, Lock, PenLine, RotateCcw, Send, Sparkles, Users } from 'lucide-react';
import { useState } from 'react';
import { formatCount } from '../../lib/util';
import type { Poll, PollResults, Reveal, RevealBlock } from '../../types';
import { BlockView, ReadMore } from './ContentBlocks';

const LETTERS = 'ABCDEFGH';
/** Longer text than this is cut short, with the rest in a panel. */
const LONG = 240;

function verdict(r: PollResults): { text: string; color: string } | null {
  if (r.myPct === null || !r.position || r.total < 2) return null;
  if (r.position === 'tied') return { text: "It's neck and neck!", color: '#FFFFFF' };
  if (r.position === 'leading') return { text: r.myPct > 50 ? 'Most people agree with you.' : 'You picked the top answer.', color: '#7DE3D4' };
  return { text: r.myPct <= 25 ? "Interesting! You're in the minority." : 'You see it differently.', color: '#FFC83D' };
}

function headline(poll: Poll, r: PollResults) {
  if (poll.myVote && r.total === 1) return { text: 'You are the first to vote!', color: '#7DE3D4' };
  return verdict(r) ?? { text: poll.closed ? 'Voting closed' : 'Results so far', color: '#FFFFFF' };
}

/** Every answer with its share and count, and yours marked. */
function Bars({ poll, results, simulated, animate }: { poll: Poll; results: PollResults; simulated: boolean; animate: boolean }) {
  return (
    <ul className="mt-2.5 flex flex-col gap-2">
      {poll.options.map((o, i) => {
        const r = results.options[i];
        const mine = poll.myVote === o.id;
        return (
          <li key={o.id} className={`relative overflow-hidden rounded-2xl bg-cream text-cocoa ${mine ? 'ring-[3px] ring-mint' : ''}`}>
            <span
              aria-hidden
              className={`absolute inset-y-0 left-0 ${animate ? 'bar-fill' : ''} ${simulated ? 'bar-simulated bg-stone-400' : mine ? 'bg-lagoon-mist' : 'bg-[#FFD9BF]'}`}
              style={{ width: `${r.pct}%`, animationDelay: animate ? `${200 + i * 70}ms` : undefined }}
            />
            <span className="relative flex items-center gap-2.5 px-2.5 py-2">
              {o.imageUrl ? (
                <img src={o.imageUrl} alt="" loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
              ) : (
                <span aria-hidden className={`slab-key ${mine ? 'bg-lagoon text-white' : 'bg-cocoa text-cream'}`}>
                  {mine ? <Check size={15} strokeWidth={3.5} /> : LETTERS[i]}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-tight">{o.label}</span>
                {mine && <span className="text-[11px] font-bold text-lagoon">Your answer</span>}
              </span>
              <span className="shrink-0 text-right leading-none">
                <span className="block font-display text-lg font-extrabold tabular-nums">{r.pct}%</span>
                <span className="mt-0.5 block text-[11px] font-medium tabular-nums text-cocoa/75">
                  {formatCount(r.votes)} {simulated ? 'simulated' : r.votes === 1 ? 'vote' : 'votes'}
                </span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const card = 'rounded-2xl bg-black/35 p-3.5';
const heading = 'font-display text-[15px] font-bold text-cream';

/** Text with a heading; long text is cut, and opens in full in a panel. */
function Prose({ title, text, icon }: { title: string; text: string; icon?: React.ReactNode }) {
  const long = text.length > LONG;
  return (
    <section className={card}>
      <h3 className={`flex items-center gap-1.5 ${heading}`}>
        {icon}
        {title}
      </h3>
      <p className={`mt-1 whitespace-pre-line text-sm leading-relaxed text-white/90 ${long ? 'line-clamp-4' : ''}`}>{text}</p>
      {long && (
        <div className="mt-2">
          <ReadMore title="Read more" tone="dark">
            <h3 className="mt-3 font-display text-[17px] font-bold">{title}</h3>
            <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed">{text}</p>
          </ReadMore>
        </div>
      )}
    </section>
  );
}

/** Reasons voters chose to show, plus the box to add your own. Real words only. */
function Community({ poll, reveal, onPov }: { poll: Poll; reveal: Reveal; onPov: () => void }) {
  const label = (id: string) => poll.options.find((o) => o.id === id)?.label ?? '';
  // Other answers first: the point is to see why people think differently.
  const povs = [...reveal.povs].sort((a, b) => Number(a.optionId === poll.myVote) - Number(b.optionId === poll.myVote));
  const mine = poll.options.find((o) => o.id === poll.myVote)?.label;
  if (!povs.length && !reveal.myPov && !mine) return null;
  const quote = (v: Reveal['povs'][number], full = false) => (
    <li key={v.id} className={`border-l-2 pl-2.5 ${v.optionId === poll.myVote ? 'border-mint' : 'border-sun'}`}>
      <p className={`text-xs font-bold ${full ? 'text-ink-300' : 'text-white/75'}`}>Chose “{label(v.optionId)}”</p>
      <p className={`text-sm leading-snug ${full ? 'text-cocoa' : 'line-clamp-3 text-white'}`}>{v.text}</p>
    </li>
  );
  return (
    <section className={card}>
      <h3 className={`flex items-center gap-1.5 ${heading}`}>
        <Users size={15} aria-hidden /> {povs.length ? 'What other voters say' : reveal.myPov ? 'Your reason' : 'Add your reason'}
      </h3>
      {povs.length > 0 && <ul className="mt-2 flex flex-col gap-2.5">{povs.slice(0, 2).map((v) => quote(v))}</ul>}
      {povs.length > 2 && (
        <div className="mt-2.5">
          <ReadMore title={`Read ${povs.length} reasons`} tone="dark">
            <p className="mt-1 text-xs text-ink-300">Written by voters who chose to share them. Names are not shown.</p>
            <ul className="mt-3 flex flex-col gap-3.5">{povs.map((v) => quote(v, true))}</ul>
          </ReadMore>
        </div>
      )}
      {reveal.myPov ? (
        <p className="mt-2.5 text-sm leading-snug text-white/90">
          <span className="flex items-center gap-1 text-xs font-bold text-white/75">
            {reveal.myPov.isPublic ? <Users size={12} aria-hidden /> : <Lock size={12} aria-hidden />}
            {reveal.myPov.isPublic ? 'Your reason, shown without your name' : 'Your reason, only you can see this'}
          </span>
          {reveal.myPov.text}
        </p>
      ) : (
        mine && (
          <button type="button" onClick={onPov} className="mt-2.5 flex min-h-11 w-full items-center gap-2 rounded-xl border border-white/35 px-3 text-left text-sm text-white/85 hover:border-white hover:text-white">
            <PenLine size={15} className="shrink-0" aria-hidden />
            <span className="truncate">What made you choose “{mine}”?</span>
          </button>
        )
      )}
    </section>
  );
}

function RevealView({ b, poll, reveal, onPov }: { b: RevealBlock; poll: Poll; reveal: Reveal; onPov: () => void }) {
  switch (b.type) {
    case 'explanation':
      return <Prose title={b.title || 'Why it is like this'} text={b.text} icon={<Lightbulb size={15} className="text-sun" aria-hidden />} />;
    case 'why_matters':
      return <Prose title="Why this question matters" text={b.text} />;
    case 'perspectives':
      return (
        <section className={card}>
          <h3 className={heading}>{b.title || 'Ways to look at it'}</h3>
          <ul className="mt-2 flex flex-col gap-2.5">
            {b.items.map((x, i) => (
              <li key={i} className="border-l-2 border-white/40 pl-2.5">
                <p className="text-[13px] font-bold text-cream">{x.label}</p>
                <p className="text-sm leading-snug text-white/90">{x.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-white/70">Written by the KyaBolte team, not by voters.</p>
        </section>
      );
    case 'related':
      return (
        <section className={card}>
          <h3 className={heading}>{b.title || 'Good to know'}</h3>
          <ul className="mt-1.5 flex flex-col gap-2">
            {b.items.map((x, i) => (
              <li key={i} className="text-sm leading-snug text-white/90">
                {x.url ? (
                  <a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-semibold text-sun underline-offset-2 hover:underline">
                    {x.label} <ExternalLink size={12} aria-hidden />
                  </a>
                ) : (
                  <span className="font-semibold text-cream">{x.label}</span>
                )}
                {x.text && <span className="block">{x.text}</span>}
              </li>
            ))}
          </ul>
        </section>
      );
    case 'community':
      return <Community poll={poll} reveal={reveal} onPov={onPov} />;
    case 'ai_insight': {
      const s = reveal.insight;
      if (!s) return null;
      return (
        <section className={card}>
          <h3 className={`flex items-center gap-1.5 ${heading}`}>
            <Sparkles size={15} className="text-sun" aria-hidden /> Why people chose
          </h3>
          <p className="mt-1 line-clamp-4 text-sm leading-relaxed text-white/90">{s.summary.overview}</p>
          <button type="button" onClick={onPov} className="mt-1.5 min-h-9 text-sm font-semibold text-sun hover:text-white">
            Read the full summary
          </button>
          <p className="text-[11px] text-white/70">Written by AI from {formatCount(s.povCount)} reasons voters shared. It reflects only those people.</p>
        </section>
      );
    }
    default:
      return <BlockView block={b} />;
  }
}

/**
 * The second side of a question: what people chose, then whatever the admin
 * set up for this slide, in their order. A block with nothing to show is
 * left out, so there are never empty sections.
 */
export function SlideBack({
  poll,
  stamped,
  animate,
  onQuestion,
  onShare,
  onPov,
}: {
  poll: Poll;
  /** The question keeps the look it had on the first side. */
  stamped: boolean;
  /** Grow the bars: only right after voting, not every time the slide comes back. */
  animate: boolean;
  onQuestion: () => void;
  onShare: () => void;
  onPov: () => void;
}) {
  const reveal = poll.reveal!;
  const [simulated, setSimulated] = useState(false);
  const results = simulated && reveal.simulated ? reveal.simulated : poll.results!;
  const head = headline(poll, poll.results!);
  const blocks = reveal.blocks.filter((b) => b.enabled);
  const canChange = !!poll.myVote && poll.allowVoteChange && !poll.closed;
  const small = 'flex min-h-9 items-center gap-1.5 rounded-full bg-black/40 px-3 text-xs font-bold text-white hover:bg-black/60';

  return (
    <div className="absolute inset-0">
      <div aria-hidden className="absolute inset-0 bg-black/25" />
      <div className="no-scrollbar relative flex h-full flex-col overflow-y-auto px-5 pb-[104px] pr-[72px] pt-[124px] lg:pb-14 lg:pt-6">
        {/* A short result sits in the middle; a long one starts at the top and scrolls. */}
        <div className="my-auto">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          {poll.categoryName && <span className="rounded-full bg-cream px-3 py-1.5 text-cocoa">{poll.categoryName}</span>}
          {poll.isTest && <TestChip />}
          {poll.sponsored && <span className="rounded-full bg-sun px-3 py-1.5 text-cocoa">Sponsored</span>}
          <button type="button" onClick={onQuestion} className={small}>
            <RotateCcw size={13} aria-hidden /> {canChange ? 'Change my vote' : 'See question'}
          </button>
        </div>

        <h2 className={stamped ? 'stamp mt-3 rounded-md px-3 py-1.5 font-display text-[19px] font-extrabold leading-[1.18] tracking-tight' : 'mt-3 font-display text-[22px] font-extrabold leading-[1.15] tracking-tight text-cream'}>
          {poll.question}
        </h2>

        <section className="mt-4" aria-label="Community result">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-display text-[17px] font-bold" style={{ color: simulated ? '#FFFFFF' : head.color }}>
              {simulated ? 'Simulated result' : head.text}
            </p>
            <p className="shrink-0 text-xs tabular-nums text-white/85">
              {formatCount(results.total)} {simulated ? 'simulated' : results.total === 1 ? 'vote' : 'votes'}
            </p>
          </div>
          <Bars key={simulated ? 's' : 'r'} poll={poll} results={results} simulated={simulated} animate={animate || simulated} />
          {reveal.simulated && (
            <div className="mt-2.5 rounded-2xl border border-dashed border-white/50 p-2.5">
              <p className="text-xs leading-snug text-white/90">
                {simulated ? 'These numbers are made up to test the design. Nobody cast these votes.' : 'This is a test question. The bars above are real votes.'}
              </p>
              <button type="button" aria-pressed={simulated} onClick={() => setSimulated(!simulated)} className={`${small} mt-2`}>
                <FlaskConical size={13} aria-hidden /> {simulated ? 'Back to real votes' : 'Show simulated result'}
              </button>
            </div>
          )}
          {!simulated && poll.results!.total >= 2 && <p className="mt-2 text-[13px] leading-relaxed text-white/90">{poll.results!.summary}</p>}
          {poll.isElection && (
            <p className="mt-2 text-xs leading-relaxed text-white/80">An opinion poll of people using KyaBolte, not an exit poll or a prediction of any election result.</p>
          )}
        </section>

        {blocks.length > 0 && (
          <div className="mt-3 flex flex-col gap-2.5">
            {blocks.map((b) => (
              <RevealView key={b.id} b={b} poll={poll} reveal={reveal} onPov={onPov} />
            ))}
          </div>
        )}

        <button type="button" onClick={onShare} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-3 text-[14px] font-bold text-cocoa hover:bg-brand-600">
          <Send size={17} aria-hidden /> Share result
        </button>
        </div>
      </div>
      {/* Hints that there is more below, without watching the scroll position. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[60px] h-12 bg-gradient-to-t from-black/45 to-transparent lg:bottom-0" />
    </div>
  );
}

export function TestChip() {
  return (
    <span title="Test content, shown while the site is in development" className="flex items-center gap-1 rounded-full border border-dashed border-white/70 bg-black/45 px-2.5 py-1.5 text-white">
      <FlaskConical size={12} aria-hidden /> Test
    </span>
  );
}
