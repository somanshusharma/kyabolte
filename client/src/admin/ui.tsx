import type { ReactNode } from 'react';
import type { PollStatus } from '../types';

// Sized for thumbs: 48px targets and 16px text (which also stops iOS zooming into inputs).
export const input =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500';
const base = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors disabled:opacity-50';
export const primary = `${base} bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800`;
export const ghost = `${base} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 active:bg-slate-200`;
export const danger = `${base} bg-red-600 text-white hover:bg-red-700 active:bg-red-800`;
export const small = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100 active:bg-slate-200 disabled:opacity-50';
export const label = 'mb-1.5 block text-sm font-semibold text-slate-700';
export const card = 'rounded-2xl border border-slate-200 bg-white p-4';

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
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      {children}
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return <p className="py-10 text-center text-base text-slate-500">Loading {what}…</p>;
}

export function Toggle({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint?: string }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-base font-medium text-slate-900">{title}</span>
        {hint && <span className="block text-sm text-slate-500">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative h-7 w-12 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-blue-600 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600/40" />
    </label>
  );
}

const tones = {
  green: 'bg-emerald-50 text-emerald-700',
  blue: 'bg-blue-50 text-blue-700',
  slate: 'bg-slate-100 text-slate-600',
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
