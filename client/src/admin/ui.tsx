import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatCount, friendlyError } from '../lib/util';
import type { PollStatus } from '../types';

// Sized for thumbs: 48px targets and 16px text (which also stops iOS zooming into inputs).
export const input =
  'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base text-cocoa placeholder:text-stone-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 disabled:bg-stone-100 disabled:text-stone-500';
const base = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors disabled:opacity-50';
export const primary = `${base} bg-brand-500 text-cocoa hover:bg-brand-600 active:bg-brand-700 active:text-white`;
export const ghost = `${base} border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 active:bg-stone-200`;
export const danger = `${base} bg-red-600 text-white hover:bg-red-700 active:bg-red-800`;
export const small = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 hover:bg-stone-100 active:bg-stone-200 disabled:opacity-50';
export const label = 'mb-1.5 block text-sm font-semibold text-stone-700';
export const card = 'rounded-2xl border border-stone-200 bg-white p-4';

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
      {children}
    </p>
  );
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-cocoa">{title}</h1>
      {children}
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return <p className="py-10 text-center text-base text-stone-500">Loading {what}…</p>;
}

export function Toggle({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-base font-medium text-cocoa">{title}</span>
        {hint && <span className="block text-sm text-stone-500">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-stone-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-teal-700 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-teal-700/40" />
    </label>
  );
}

const tones = {
  green: 'bg-emerald-50 text-emerald-700',
  blue: 'bg-teal-50 text-teal-700',
  slate: 'bg-stone-100 text-stone-600',
  orange: 'bg-orange-50 text-orange-700',
};

/** What a poll's stored status means right now. */
export function displayStatus(p: { status: PollStatus; scheduledAt: string | null; closesAt: string | null }): { text: string; tone: keyof typeof tones } {
  const now = Date.now();
  if (p.status === 'archived') return { text: 'Archived', tone: 'slate' };
  if (p.status === 'draft') return { text: 'Draft', tone: 'slate' };
  if (p.status === 'scheduled' && p.scheduledAt && Date.parse(p.scheduledAt) > now) return { text: 'Scheduled', tone: 'blue' };
  if (p.closesAt && Date.parse(p.closesAt) <= now) return { text: 'Closed', tone: 'orange' };
  return { text: 'Published', tone: 'green' };
}

export function StatusBadge(props: { status: PollStatus; scheduledAt: string | null; closesAt: string | null }) {
  const { text, tone } = displayStatus(props);
  return <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tones[tone]}`}>{text}</span>;
}

export const pollLink = (slug: string) => `${window.location.origin}/p/${slug}`;
export const whatsappLink = (question: string, slug: string) =>
  `https://wa.me/?text=${encodeURIComponent(`${question}\nKya bolte? Vote and see where you stand:\n${pollLink(slug)}`)}`;

// ------------------------------------------------- analytics building blocks

/** Loads data for a screen and exposes loading, error and reload. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(() => {
    const mine = ++seq.current;
    setError('');
    setLoading(true);
    load()
      .then((d) => mine === seq.current && setData(d))
      .catch((err) => mine === seq.current && setError(friendlyError(err)))
      .finally(() => mine === seq.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, error, loading, reload, setData };
}

export function Retry({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <ErrorNote>{error}</ErrorNote>
      <button type="button" onClick={onRetry} className={ghost}>Try again</button>
    </div>
  );
}

export function Header({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold text-cocoa">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-600">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Panel({ title, hint, action, children, className = '' }: { title?: ReactNode; hint?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-stone-200 bg-white p-4 md:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold text-cocoa">{title}</h2>}
            {hint && <p className="mt-0.5 text-sm text-stone-500">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A headline number with an optional change against the previous period of the same length. */
export function StatTile({ label: text, value, hint, current, previous, upIsGood = true, live = false }: { label: string; value: ReactNode; hint?: ReactNode; current?: number; previous?: number; upIsGood?: boolean; live?: boolean }) {
  let delta: ReactNode = null;
  if (current != null && previous != null) {
    if (previous === 0) delta = current > 0 ? <span className="text-stone-500">new this period</span> : null;
    else {
      const pct = ((current - previous) / previous) * 100;
      const good = pct === 0 ? null : (pct > 0) === upIsGood;
      delta = (
        <span className={good == null ? 'text-stone-500' : good ? 'text-emerald-700' : 'text-red-700'}>
          {pct > 0 ? '▲' : pct < 0 ? '▼' : '='} {Math.abs(pct).toFixed(pct !== 0 && Math.abs(pct) < 10 ? 1 : 0)}% <span className="text-stone-500">vs previous period</span>
        </span>
      );
    }
  }
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4">
      <p className="flex items-center gap-1.5 text-sm font-medium text-stone-600">
        {live && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:hidden" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" /></span>}
        {text}
      </p>
      <p className="mt-1 text-2xl font-semibold text-cocoa md:text-3xl">{typeof value === 'number' ? formatCount(value) : value}</p>
      {(delta || hint) && <p className="mt-0.5 text-xs leading-snug">{delta}{delta && hint ? <br /> : null}{hint && <span className="text-stone-500">{hint}</span>}</p>}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-5 py-8 text-center">
      {icon && <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full bg-ink-950 text-brand-700">{icon}</div>}
      <p className="text-base font-semibold text-cocoa">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-stone-600">{children}</div>}
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, label: aria }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={aria} className="inline-flex flex-wrap gap-1 rounded-xl border border-stone-200 bg-white p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors ${o.value === value ? 'bg-teal-700 text-white' : 'text-stone-700 hover:bg-stone-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pill({ children, tone = 'stone' }: { children: ReactNode; tone?: 'stone' | 'teal' | 'brand' | 'amber' | 'green' | 'red' }) {
  const map = {
    stone: 'bg-stone-100 text-stone-700',
    teal: 'bg-teal-50 text-teal-800',
    brand: 'bg-ink-950 text-brand-700',
    amber: 'bg-amber-50 text-amber-800',
    green: 'bg-emerald-50 text-emerald-800',
    red: 'bg-red-50 text-red-800',
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[tone]}`}>{children}</span>;
}

export function formatDuration(seconds: number): string {
  if (!seconds) return '0 s';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  if (m < 60) return s ? `${m} min ${s} s` : `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
