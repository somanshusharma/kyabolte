import { CalendarDays } from 'lucide-react';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { addDays, istToday, makeRange, rangeLabel, type DateRange, type RangeKey } from '../lib/analytics';
import { Segmented } from './ui';

/** One date range shared by every analytics screen, so switching screens keeps the period. */
const Ctx = createContext<{ range: DateRange; setRange: (r: DateRange) => void; refresh: () => void } | null>(null);
const KEY = 'kb_admin_range';

function initial(): DateRange {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { key: RangeKey; customFrom?: string; customTo?: string } | null;
    if (saved) return makeRange(saved.key, saved.customFrom, saved.customTo);
  } catch {
    // use the default
  }
  return makeRange('7d');
}

export function RangeProvider({ children }: { children: ReactNode }) {
  const [range, setState] = useState<DateRange>(initial);
  const value = useMemo(
    () => ({
      range,
      setRange: (r: DateRange) => {
        sessionStorage.setItem(KEY, JSON.stringify({ key: r.key, customFrom: r.customFrom, customTo: r.customTo }));
        setState(r);
      },
      // "Today" and the rolling ranges end at the current moment; recompute them before reloading.
      refresh: () => setState(makeRange(range.key, range.customFrom, range.customTo)),
    }),
    [range],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRange() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRange outside RangeProvider');
  return v;
}

/** Today / Yesterday / 7 days / 30 days / Custom, in Indian time. */
export function RangePicker() {
  const { range, setRange } = useRange();
  const today = istToday();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented<RangeKey>
        label="Date range"
        value={range.key}
        onChange={(k) => setRange(makeRange(k, range.customFrom, range.customTo))}
        options={(['today', 'yesterday', '7d', '30d', 'custom'] as RangeKey[]).map((k) => ({ value: k, label: rangeLabel[k] }))}
      />
      {range.key === 'custom' && (
        <div className="flex items-center gap-1.5 text-sm">
          <CalendarDays size={16} className="text-stone-500" aria-hidden />
          <label className="sr-only" htmlFor="range-from">From</label>
          <input id="range-from" type="date" max={today} min={addDays(today, -399)} value={range.customFrom} onChange={(e) => e.target.value && setRange(makeRange('custom', e.target.value, range.customTo))} className="min-h-10 rounded-lg border border-stone-300 bg-white px-2 text-sm" />
          <span className="text-stone-500">to</span>
          <label className="sr-only" htmlFor="range-to">To</label>
          <input id="range-to" type="date" max={today} min={range.customFrom} value={range.customTo} onChange={(e) => e.target.value && setRange(makeRange('custom', range.customFrom, e.target.value))} className="min-h-10 rounded-lg border border-stone-300 bg-white px-2 text-sm" />
        </div>
      )}
    </div>
  );
}

const IST = 'Asia/Kolkata';
export const fmtHour = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: IST });
export const fmtDay = (day: string) => new Date(`${day.slice(0, 10)}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST });
export const fmtDayHour = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: IST });

export function describeRange(r: DateRange): string {
  const f = r.from.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST });
  const last = new Date(r.to.getTime() - 1).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST });
  return f === last ? f : `${f} – ${last}`;
}
