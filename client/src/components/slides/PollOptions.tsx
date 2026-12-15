import { Check } from 'lucide-react';
import { formatCount } from '../../lib/util';
import type { Poll } from '../../types';

interface Props {
  poll: Poll;
  /** The option being saved, if any. */
  pending: string | null;
  canVote: boolean;
  canChange: boolean;
  onVote: (optionId: string) => void;
  onChange: (optionId: string) => void;
}

const LETTERS = 'ABCDEFGH';

/**
 * The answers of a poll, drawn for its format: letter-keyed slabs, a YES/NO
 * pair, or picture tiles. After voting (or when results are public) each
 * answer shows its share, with the bar growing in from the left.
 */
export function PollOptions(props: Props) {
  const { poll } = props;
  if (poll.format === 'yes_no' && poll.options.length === 2) return <YesNo {...props} />;
  if (poll.format === 'image_choice' && poll.options.every((o) => o.imageUrl)) return <ImageGrid {...props} />;
  return <Slabs {...props} />;
}

/** What a tap on an option does right now, or null if it does nothing. */
function action({ poll, pending, canVote, canChange, onVote, onChange }: Props, optionId: string) {
  if (pending) return null;
  if (canVote) return () => onVote(optionId);
  if (canChange && optionId !== poll.myVote) return () => onChange(optionId);
  return null;
}

function label(poll: Poll, optionText: string, canChange: boolean, mine: boolean) {
  return canChange && !mine ? `Change my vote to ${optionText}` : undefined;
}

function Slabs(props: Props) {
  const { poll, pending, canChange } = props;
  const r = poll.results;
  return (
    <div className="mt-4 flex flex-col gap-2.5">
      {poll.options.map((option, i) => {
        const res = r?.options[i];
        const mine = poll.myVote === option.id;
        const onClick = action(props, option.id);
        const key = (
          <span className={`slab-key ${mine ? 'bg-lagoon text-white' : 'bg-cocoa text-cream'}`} aria-hidden>
            {mine ? <Check size={15} strokeWidth={3.5} /> : LETTERS[i]}
          </span>
        );
        const inner = res ? (
          <>
            <span aria-hidden className={`bar-fill absolute inset-y-0 left-0 ${mine ? 'bg-lagoon-mist' : 'bg-[#FFD9BF]'}`} style={{ width: `${res.pct}%`, animationDelay: `${i * 60}ms` }} />
            <span className="relative flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-3">
                {key}
                <span>{option.label}</span>
              </span>
              <span className="shrink-0 text-right leading-none">
                <span className="block font-display text-lg font-extrabold tabular-nums">{res.pct}%</span>
                <span className="block text-[11px] font-medium tabular-nums text-cocoa/70">{formatCount(res.votes)}</span>
              </span>
            </span>
          </>
        ) : (
          <span className="relative flex items-center gap-3">
            {key}
            <span className="min-w-0">{option.label}</span>
            {pending === option.id && <span className="ml-auto text-xs font-medium text-cocoa/70">Saving…</span>}
          </span>
        );
        const cls = `slab relative w-full overflow-hidden rounded-2xl px-3 py-3 text-left text-[16px] font-semibold text-cocoa ${
          mine || pending === option.id ? (res ? 'bg-cream ring-2 ring-mint' : 'bg-lagoon-mist') : 'bg-cream'
        }`;
        return onClick ? (
          <button key={option.id} type="button" onClick={onClick} aria-busy={pending === option.id} aria-label={label(poll, option.label, canChange, mine)} className={`${cls} hover:bg-white`}>
            {inner}
          </button>
        ) : (
          <div key={option.id} className={cls}>
            {inner}
            {mine && <span className="sr-only"> (your answer)</span>}
          </div>
        );
      })}
    </div>
  );
}

function YesNo(props: Props) {
  const { poll, pending, canChange } = props;
  const r = poll.results;
  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      {poll.options.map((option, i) => {
        const res = r?.options[i];
        const mine = poll.myVote === option.id;
        const onClick = action(props, option.id);
        const first = i === 0;
        const cls = `slab relative flex min-h-[112px] flex-col items-center justify-center overflow-hidden rounded-3xl px-3 py-4 text-center ${
          first ? 'bg-sun text-cocoa' : 'bg-cream text-cocoa'
        } ${mine ? 'ring-4 ring-mint' : ''} ${pending === option.id ? 'opacity-80' : ''}`;
        const inner = (
          <>
            {res && <span aria-hidden className="bar-fill absolute inset-x-0 bottom-0 h-1.5 bg-cocoa/80" style={{ width: `${res.pct}%` }} />}
            <span className="font-display text-[30px] font-extrabold uppercase leading-none tracking-tight">{option.label}</span>
            {res ? (
              <span className="mt-2 animate-pop font-display text-xl font-extrabold tabular-nums">
                {res.pct}% <span className="text-xs font-semibold text-cocoa/70">· {formatCount(res.votes)}</span>
              </span>
            ) : pending === option.id ? (
              <span className="mt-2 text-xs font-medium text-cocoa/70">Saving…</span>
            ) : null}
            {mine && (
              <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold">
                <Check size={13} strokeWidth={3.5} aria-hidden /> Your vote
              </span>
            )}
          </>
        );
        return onClick ? (
          <button key={option.id} type="button" onClick={onClick} aria-busy={pending === option.id} aria-label={label(poll, option.label, canChange, mine)} className={cls}>
            {inner}
          </button>
        ) : (
          <div key={option.id} className={cls}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}

function ImageGrid(props: Props) {
  const { poll, pending, canChange } = props;
  const r = poll.results;
  return (
    <div className={`mt-4 grid gap-2.5 ${poll.options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {poll.options.map((option, i) => {
        const res = r?.options[i];
        const mine = poll.myVote === option.id;
        const onClick = action(props, option.id);
        const cls = `slab relative overflow-hidden rounded-2xl bg-cream text-left text-cocoa ${mine ? 'ring-4 ring-mint' : ''}`;
        const inner = (
          <>
            <img src={option.imageUrl!} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
            <span className="absolute left-2 top-2 slab-key bg-cocoa/85 text-cream" aria-hidden>
              {mine ? <Check size={15} strokeWidth={3.5} /> : LETTERS[i]}
            </span>
            {res && (
              <span className="absolute right-2 top-2 animate-pop rounded-full bg-sun px-2 py-1 font-display text-sm font-extrabold tabular-nums">{res.pct}%</span>
            )}
            <span className="relative block px-2.5 py-2 text-sm font-semibold leading-tight">
              {res && <span aria-hidden className={`bar-fill absolute inset-y-0 left-0 ${mine ? 'bg-lagoon-mist' : 'bg-[#FFD9BF]'}`} style={{ width: `${res.pct}%` }} />}
              <span className="relative">{pending === option.id ? 'Saving…' : option.label}</span>
            </span>
          </>
        );
        return onClick ? (
          <button key={option.id} type="button" onClick={onClick} aria-busy={pending === option.id} aria-label={label(poll, option.label, canChange, mine) ?? option.label} className={`${cls} hover:brightness-105`}>
            {inner}
          </button>
        ) : (
          <div key={option.id} className={cls}>
            {inner}
          </div>
        );
      })}
    </div>
  );
}
