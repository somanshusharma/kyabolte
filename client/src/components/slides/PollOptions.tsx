import { Check } from 'lucide-react';
import type { Poll } from '../../types';

interface Props {
  poll: Poll;
  /** The slide is short of space. */
  tight?: boolean;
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
 * pair, or picture tiles. They never show numbers: results are on the second
 * side of the slide. After voting, your answer is ticked.
 */
export function PollOptions(props: Props) {
  const { poll } = props;
  if (poll.format === 'yes_no' && poll.options.length === 2) return <YesNo {...props} />;
  if (poll.format === 'image_choice' && poll.options.every((o) => o.imageUrl)) return <ImageGrid {...props} />;
  return <Slabs {...props} />;
}

/** One answer: a button while it can be tapped, plain text once it cannot. */
function Answer({ props, id, text, className, children }: { props: Props; id: string; text: string; className: string; children: React.ReactNode }) {
  const { poll, pending, canVote, canChange, onVote, onChange } = props;
  const mine = poll.myVote === id;
  if (canVote || (canChange && !mine)) {
    return (
      <button
        type="button"
        disabled={!!pending}
        onClick={() => (canVote ? onVote(id) : onChange(id))}
        aria-busy={pending === id}
        aria-label={canChange ? `Change my vote to ${text}` : text}
        className={className}
      >
        {children}
      </button>
    );
  }
  return (
    <div className={className}>
      {children}
      {mine && <span className="sr-only"> (your answer)</span>}
    </div>
  );
}

function Slabs(props: Props) {
  const { poll, pending, tight } = props;
  return (
    <div className={`flex flex-col ${tight ? 'mt-3 gap-2' : 'mt-4 gap-2.5'}`}>
      {poll.options.map((option, i) => {
        const mine = poll.myVote === option.id;
        const on = mine || pending === option.id;
        return (
          <Answer
            key={option.id}
            props={props}
            id={option.id}
            text={option.label}
            className={`slab flex w-full items-center gap-3 rounded-2xl px-3 text-left font-semibold text-cocoa ${tight ? 'py-2 text-[15px]' : 'py-3 text-[16px]'} ${on ? 'bg-lagoon-mist' : 'bg-cream enabled:hover:bg-white'}`}
          >
            <span className={`slab-key ${on ? 'bg-lagoon text-white' : 'bg-cocoa text-cream'}`} aria-hidden>
              {mine ? <Check size={15} strokeWidth={3.5} /> : LETTERS[i]}
            </span>
            <span className="min-w-0 flex-1">{option.label}</span>
            {pending === option.id && <Saving />}
          </Answer>
        );
      })}
    </div>
  );
}

function YesNo(props: Props) {
  const { poll, pending, tight } = props;
  return (
    <div className={`grid grid-cols-2 ${tight ? 'mt-3 gap-2.5' : 'mt-4 gap-3'}`}>
      {poll.options.map((option, i) => {
        const mine = poll.myVote === option.id;
        const on = mine || pending === option.id;
        return (
          <Answer
            key={option.id}
            props={props}
            id={option.id}
            text={option.label}
            className={`slab relative flex flex-col items-center justify-center rounded-3xl px-3 py-3 text-center text-cocoa ${tight ? 'min-h-[76px]' : 'min-h-[112px]'} ${i === 0 ? 'bg-sun' : 'bg-cream'} ${on ? 'ring-4 ring-mint' : ''}`}
          >
            <span className={`font-display font-extrabold uppercase leading-none tracking-tight ${option.label.length > 8 ? 'text-[20px]' : 'text-[30px]'}`}>{option.label}</span>
            {pending === option.id && <Saving className="mt-2" />}
            {mine && (
              <span className="mt-1.5 inline-flex items-center gap-1 text-xs font-bold">
                <Check size={13} strokeWidth={3.5} aria-hidden /> Your vote
              </span>
            )}
          </Answer>
        );
      })}
    </div>
  );
}

function ImageGrid(props: Props) {
  const { poll, pending, tight } = props;
  return (
    <div className={`grid gap-2.5 ${tight ? 'mt-3' : 'mt-4'} ${poll.options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {poll.options.map((option, i) => {
        const mine = poll.myVote === option.id;
        const on = mine || pending === option.id;
        return (
          <Answer key={option.id} props={props} id={option.id} text={option.label} className={`slab relative overflow-hidden rounded-2xl bg-cream text-left text-cocoa ${on ? 'ring-4 ring-mint' : ''}`}>
            <img src={option.imageUrl!} alt="" decoding="async" className={`w-full bg-ink-700 object-cover ${tight ? 'aspect-[8/5]' : 'aspect-square'}`} />
            <span className={`slab-key absolute left-2 top-2 ${on ? 'bg-lagoon text-white' : 'bg-cocoa text-cream'}`} aria-hidden>
              {mine ? <Check size={15} strokeWidth={3.5} /> : LETTERS[i]}
            </span>
            <span className="flex items-center justify-between gap-1 px-2.5 py-2 text-sm font-semibold leading-tight">
              {option.label}
              {pending === option.id && <Saving />}
            </span>
          </Answer>
        );
      })}
    </div>
  );
}

/** A small spinner: the feed stays scrollable while a vote is being saved. */
function Saving({ className = '' }: { className?: string }) {
  return (
    <span role="status" className={className}>
      <span aria-hidden className="block h-4 w-4 animate-spin rounded-full border-2 border-cocoa/25 border-t-cocoa" />
      <span className="sr-only">Saving your vote</span>
    </span>
  );
}
