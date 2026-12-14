import { Check, ChevronDown, Share2, Users } from 'lucide-react';
import { useState } from 'react';
import { formatCount, friendlyError } from '../lib/util';
import type { Poll } from '../types';
import { CategoryArt } from './CategoryArt';

interface Props {
  poll: Poll;
  onVote: (poll: Poll, optionId: string) => Promise<void>;
  onShare: (poll: Poll) => void;
  onNext?: () => void;
  /** Position in the feed, shown as a small "3 / 40". */
  progress?: { index: number; total: number };
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function standing(poll: Poll): { title: string; tone: 'green' | 'orange' | 'blue' } | null {
  const r = poll.results;
  if (!r || r.myPct === null || !r.position) return null;
  if (r.position === 'tied') return { title: "It's neck and neck!", tone: 'blue' };
  if (r.position === 'leading') {
    return { title: r.myPct > 50 ? 'Most people agree with you.' : 'You picked the top answer.', tone: 'green' };
  }
  return { title: r.myPct <= 25 ? "Interesting! You're in the minority." : 'You see it differently.', tone: 'orange' };
}

const tones = { green: 'text-teal-700', orange: 'text-brand-300', blue: 'text-cocoa' };

export function PollCard({ poll, onVote, onShare, onNext, progress }: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);

  const r = poll.results;
  const voted = !!poll.myVote;
  const canVote = !voted && !poll.closed;
  const verdict = standing(poll);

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

  return (
    <article className="relative mx-auto flex w-full max-w-[460px] flex-col">
      <CategoryArt category={poll.category} />

      <div className="relative flex items-start justify-between gap-2 text-xs font-semibold">
        <div className="flex flex-wrap items-center gap-2">
          {poll.categoryName && <span className="rounded-full bg-ink-700 px-2.5 py-1 text-cocoa">{poll.categoryName}</span>}
          {poll.featured && <span className="rounded-full bg-ink-700 px-2.5 py-1 text-brand-300">Featured</span>}
          {poll.sponsored && (
            <span className="rounded-full border border-ink-600 px-2.5 py-1 text-cocoa/80">
              Sponsored{poll.sponsorName ? ` by ${poll.sponsorName}` : ''}
            </span>
          )}
        </div>
        <span className="-mr-2 -mt-1.5 flex shrink-0 items-center gap-1">
          {progress && progress.total > 0 && (
            <span className="tabular-nums text-ink-300" aria-label={`Question ${progress.index} of ${progress.total}`}>
              {progress.index} / {progress.total}
            </span>
          )}
          <button
            type="button"
            onClick={() => onShare(poll)}
            aria-label="Share this question"
            className="rounded-full p-2 text-cocoa/80 hover:bg-ink-700 hover:text-cocoa"
          >
            <Share2 size={17} />
          </button>
        </span>
      </div>

      {poll.imageUrl && !imageFailed && (
        <img
          src={poll.imageUrl}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
          className="relative mt-4 aspect-[16/9] max-h-[22dvh] w-full rounded-2xl object-cover"
        />
      )}

      <h2 className="relative mt-4 font-display text-[26px] font-bold leading-[1.2] tracking-tight text-cocoa sm:text-[30px] [@media(max-height:700px)]:text-[22px]">
        {poll.question}
      </h2>

      <div className="relative mt-5 flex flex-col gap-2.5">
        {poll.options.map((option, i) => {
          const res = r?.options[i];
          const mine = poll.myVote === option.id;
          const base = 'relative w-full overflow-hidden rounded-2xl border px-4 py-3.5 text-left text-[16px] font-medium transition-colors [@media(max-height:700px)]:py-2.5';
          if (res) {
            return (
              <div
                key={option.id}
                className={`${base} ${mine ? 'border-teal-700 bg-white' : 'border-ink-600 bg-white'}`}
              >
                <div
                  className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${mine ? 'bg-[#A7E8DF]' : 'bg-[#FFD9BF]'}`}
                  style={{ width: `${res.pct}%` }}
                />
                <div className="relative flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    {mine && <Check size={17} className="shrink-0 text-teal-700" aria-label="Your answer" />}
                    <span className={mine ? 'text-cocoa' : 'text-cocoa/85'}>{option.label}</span>
                  </span>
                  <span className="font-display text-xl font-bold tabular-nums text-cocoa">{res.pct}%</span>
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
              className={`${base} ${
                mine || pending === option.id
                  ? 'border-teal-700 bg-[#A7E8DF] text-cocoa'
                  : 'border-ink-600 bg-white text-cocoa hover:border-brand-500 hover:bg-ink-700 active:scale-[0.99] disabled:opacity-60'
              }`}
            >
              <span className="flex items-center gap-2">
                {mine && <Check size={17} className="text-teal-700" />}
                {option.label}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="relative mt-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {canVote && !r && (
        <p className="relative mt-4 flex items-center gap-1.5 text-sm text-ink-300">
          <Users size={15} />
          {poll.totalVotes > 0 ? `${formatCount(poll.totalVotes)} ${poll.totalVotes === 1 ? 'vote' : 'votes'}. ` : ''}Tum kya choose karoge? Tap to see what people think.
        </p>
      )}

      {r && (
        <div className="relative mt-4 animate-rise">
          <div className="flex items-baseline justify-between gap-3">
            {verdict ? (
              <p className={`font-display text-lg font-bold ${tones[verdict.tone]}`}>{verdict.title}</p>
            ) : (
              <p className="font-display text-lg font-bold text-cocoa">{poll.closed ? 'Voting closed' : 'Results so far'}</p>
            )}
            <p className="shrink-0 text-xs text-ink-300">{formatCount(r.total)} {r.total === 1 ? 'vote' : 'votes'}</p>
          </div>
          {r.myPct !== null && (
            <p className="mt-0.5 text-sm text-cocoa/85">
              {r.myPct}% of participating users chose the same answer.
            </p>
          )}
          <div className="mt-3 rounded-2xl bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">What people think</p>
            <p className="mt-1 text-sm leading-relaxed text-cocoa/85">{r.summary}</p>
          </div>
        </div>
      )}

      {voted && !r && (
        <p className="relative mt-4 animate-rise rounded-2xl bg-white p-3.5 text-sm leading-relaxed text-cocoa/85">
          Your vote is in. Results will be revealed when voting closes
          {poll.closesAt ? ` on ${formatDate(poll.closesAt)}` : ''}.
        </p>
      )}

      {!voted && poll.closed && !r && <p className="relative mt-4 text-sm text-ink-300">Voting has closed for this question.</p>}

      {(voted || r) && (
        <div className="relative mt-4 flex gap-2.5">
          {voted && (
            <button
              type="button"
              onClick={() => onShare(poll)}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-500 px-4 py-3.5 text-[15px] font-semibold text-cocoa transition-colors hover:bg-brand-600"
            >
              <Share2 size={18} /> Share my result
            </button>
          )}
          {onNext && (
            <button
              type="button"
              onClick={onNext}
              className={`flex items-center justify-center gap-1.5 rounded-2xl border border-ink-600 px-4 py-3.5 text-[15px] font-semibold text-cocoa transition-colors hover:bg-ink-700 ${voted ? '' : 'flex-1'}`}
            >
              Next <ChevronDown size={18} />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
