import { Check, ChevronDown, Send, Users } from 'lucide-react';
import { useState } from 'react';
import { formatCount, friendlyError } from '../lib/util';
import type { Poll } from '../types';
import { categoryIcon } from './CategoryArt';

interface Props {
  poll: Poll;
  onVote: (poll: Poll, optionId: string) => Promise<void>;
  onShare: (poll: Poll) => void;
  onNext: () => void;
  progress: { index: number; total: number };
}

/** Backdrop colour per category, used when a poll has no photo. Each is dark enough for white text. */
const backdrop: Record<string, string> = {
  sports: '#0F766E',
  entertainment: '#B93C0B',
  relationships: '#134E4A',
  gaming: '#2A1A14',
  tech: '#0F766E',
  career: '#2A1A14',
  food: '#B93C0B',
  trending: '#9A3412',
};

function verdict(poll: Poll): { text: string; color: string } | null {
  const r = poll.results;
  if (!r || r.myPct === null || !r.position) return null;
  if (r.position === 'tied') return { text: "It's neck and neck!", color: '#FFFFFF' };
  if (r.position === 'leading') return { text: r.myPct > 50 ? 'Most people agree with you.' : 'You picked the top answer.', color: '#7DE3D4' };
  return { text: r.myPct <= 25 ? "Interesting! You're in the minority." : 'You see it differently.', color: '#FFC83D' };
}

/**
 * One full-screen question in the feed: the poll's photo (or its category
 * colour) fills the screen, with the question, answers and actions over it.
 */
export function FeedCard({ poll, onVote, onShare, onNext, progress }: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);

  const r = poll.results;
  const voted = !!poll.myVote;
  const canVote = !voted && !poll.closed;
  const outcome = verdict(poll);
  const hasPhoto = !!poll.imageUrl && !imageFailed;
  const { icon: Icon } = categoryIcon(poll.category);

  async function vote(optionId: string) {
    if (!canVote || pending) return;
    setPending(optionId);
    setError('');
    try {
      await onVote(poll, optionId);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(null);
    }
  }

  const rail = 'flex flex-col items-center gap-1 text-[11px] font-semibold text-white';
  const railButton = 'grid h-12 w-12 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60';

  return (
    <article
      className="relative h-full w-full overflow-hidden text-white lg:mx-auto lg:max-w-[440px] lg:rounded-[32px]"
      style={{ backgroundColor: backdrop[poll.category] ?? '#2A1A14' }}
    >
      {hasPhoto ? (
        <img src={poll.imageUrl!} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <Icon aria-hidden size={300} strokeWidth={0.9} className="absolute -right-16 top-24 text-white opacity-[0.12]" />
      )}
      {/* Scrim: keeps the logo and the question readable over any photo. */}
      <div aria-hidden className={`absolute inset-0 bg-gradient-to-b ${hasPhoto ? 'from-black/60 via-black/10 to-black/85' : 'from-black/30 via-transparent to-black/45'}`} />

      <div className="no-scrollbar relative flex h-full flex-col overflow-y-auto px-5 pb-[84px] pr-[76px] pt-[128px] lg:pb-7 lg:pt-8">
        <div className="mt-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {poll.categoryName && <span className="rounded-full bg-[#FFF7EE] px-3 py-1.5 text-cocoa">{poll.categoryName}</span>}
            {poll.featured && <span className="rounded-full bg-black/45 px-3 py-1.5 text-[#FFC83D] backdrop-blur">Featured</span>}
            {poll.sponsored && (
              <span className="rounded-full bg-black/45 px-3 py-1.5 text-white backdrop-blur">Sponsored{poll.sponsorName ? ` by ${poll.sponsorName}` : ''}</span>
            )}
          </div>

          <h2 className="mt-4 inline-block -rotate-2 rounded-md bg-[#FFC83D] px-4 py-2.5 font-display text-[28px] font-extrabold leading-[1.12] tracking-tight text-cocoa shadow-lg sm:text-[32px]">
            {poll.question}
          </h2>

          <div className="mt-5 flex flex-col gap-2.5">
            {poll.options.map((option, i) => {
              const res = r?.options[i];
              const mine = poll.myVote === option.id;
              const pill = 'relative w-full overflow-hidden rounded-full px-4 py-3.5 text-left text-[16px] font-semibold text-cocoa';
              const dot = `grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full border-2 ${mine ? 'border-teal-700 bg-teal-700 text-[#fff]' : 'border-cocoa/70'}`;
              if (res) {
                return (
                  <div key={option.id} className={`${pill} bg-[#FFF7EE] ${mine ? 'ring-2 ring-[#7DE3D4]' : ''}`}>
                    <div className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${mine ? 'bg-[#A7E8DF]' : 'bg-[#FFD9BF]'}`} style={{ width: `${res.pct}%` }} />
                    <div className="relative flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <span className={dot}>{mine && <Check size={14} strokeWidth={3.5} aria-label="Your answer" />}</span>
                        <span>{option.label}</span>
                      </span>
                      <span className="font-display text-lg font-extrabold tabular-nums">{res.pct}%</span>
                    </div>
                  </div>
                );
              }
              return (
                <button
                  key={option.id}
                  type="button"
                  disabled={!canVote || !!pending}
                  onClick={() => vote(option.id)}
                  className={`${pill} flex items-center gap-3 transition-colors active:scale-[0.99] disabled:opacity-70 ${
                    mine || pending === option.id ? 'bg-[#A7E8DF]' : 'bg-[#FFF7EE] hover:bg-white'
                  }`}
                >
                  <span className={dot}>{mine && <Check size={14} strokeWidth={3.5} />}</span>
                  {option.label}
                </button>
              );
            })}
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-black/55 px-3 py-2 text-sm font-medium text-[#FFC83D]">
              {error}
            </p>
          )}

          {!r && (
            <p className="mt-4 flex items-center gap-2 text-sm font-medium text-white/90">
              <Users size={16} />
              {voted
                ? `Your vote is in. Results are revealed when voting closes.`
                : poll.closed
                  ? 'Voting has closed for this question.'
                  : poll.totalVotes > 0
                    ? `${formatCount(poll.totalVotes)} ${poll.totalVotes === 1 ? 'vote' : 'votes'} · tap to see what people think`
                    : 'Be the first to vote'}
            </p>
          )}

          {r && (
            <div className="mt-4 animate-rise rounded-2xl bg-black/50 p-3.5 backdrop-blur">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-display text-[17px] font-bold" style={{ color: outcome?.color ?? '#FFFFFF' }}>
                  {outcome?.text ?? (poll.closed ? 'Voting closed' : 'Results so far')}
                </p>
                <p className="shrink-0 text-xs text-white/80">
                  {formatCount(r.total)} {r.total === 1 ? 'vote' : 'votes'}
                </p>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-white/90">{r.summary}</p>
            </div>
          )}

          {voted && (
            <button
              type="button"
              onClick={() => onShare(poll)}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-4 py-3.5 text-[15px] font-bold text-cocoa hover:bg-brand-600"
            >
              <Send size={18} /> Share my result
            </button>
          )}
        </div>
      </div>

      <div className="absolute bottom-[96px] right-3 z-10 flex flex-col items-center gap-4 lg:bottom-8">
        <span className="rounded-full bg-black/40 px-2 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur" aria-label={`Question ${progress.index} of ${progress.total}`}>
          {progress.index}/{progress.total}
        </span>
        <span className={rail}>
          <button type="button" onClick={() => onShare(poll)} aria-label="Share this question" className={railButton}>
            <Send size={21} />
          </button>
          Share
        </span>
        <span className={rail}>
          <button type="button" onClick={onNext} aria-label="Next question" className={railButton}>
            <ChevronDown size={24} />
          </button>
          Next
        </span>
      </div>
    </article>
  );
}
