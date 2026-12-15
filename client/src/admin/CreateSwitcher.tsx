import { BadgeDollarSign, ListChecks, Target, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';

export type CreateKind = 'poll' | 'sponsored' | 'prediction' | 'challenge';

const KINDS: { kind: CreateKind; label: string; to: string; icon: typeof ListChecks }[] = [
  { kind: 'poll', label: 'Poll', to: '/admin/create', icon: ListChecks },
  { kind: 'prediction', label: 'Prediction', to: '/admin/predictions?new=1', icon: Target },
  { kind: 'challenge', label: 'Weekly challenge', to: '/admin/challenge?new=1', icon: Zap },
  { kind: 'sponsored', label: 'Sponsored poll', to: '/admin/create?sponsored=1', icon: BadgeDollarSign },
];

/** One place to start anything new: each choice opens its own editor. */
export function CreateSwitcher({ current }: { current: CreateKind }) {
  return (
    <nav aria-label="What are you creating?" className="mb-5">
      <p className="mb-2 text-sm font-semibold text-stone-600">What are you creating?</p>
      <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1">
        {KINDS.map(({ kind, label, to, icon: Icon }) => (
          <Link
            key={kind}
            to={to}
            aria-current={current === kind ? 'page' : undefined}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold ${
              current === kind ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'
            }`}
          >
            <Icon size={16} aria-hidden /> {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
