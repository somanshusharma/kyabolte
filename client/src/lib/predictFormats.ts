import type { ChoiceFormat, Crowd, Prediction, PredictionAnswer, PredictionConfig, PredictionFormat } from '../types';

/**
 * Prediction formats on the client: names, the scoring rule printed on each
 * slide, starting answers, and checks that mirror the server's (the server
 * still decides; these only give a quick, friendly message).
 */

type Shape = Pick<Prediction, 'format' | 'points' | 'config'>;

export const CHOICE_FORMATS: ChoiceFormat[] = ['choice', 'winner', 'yes_no', 'range_choice', 'custom'];
export const isChoiceFormat = (f: PredictionFormat): f is ChoiceFormat => (CHOICE_FORMATS as string[]).includes(f);

export const FORMATS: { id: PredictionFormat; label: string; hint: string }[] = [
  { id: 'winner', label: 'Winner', hint: 'Two or three sides of a match-up, with an optional draw.' },
  { id: 'yes_no', label: 'YES / NO', hint: 'Will it happen or not.' },
  { id: 'choice', label: 'Multiple choice', hint: 'Two to eight options; one is right.' },
  { id: 'range_choice', label: 'Score ranges', hint: 'Ranges as options, such as 200 to 249 runs.' },
  { id: 'exact_number', label: 'Exact number', hint: 'People enter a number; close answers can earn half points.' },
  { id: 'numeric_range', label: 'Numeric range', hint: 'People give a range; narrower ranges earn more.' },
  { id: 'score', label: 'Exact score', hint: 'A score for each side; the right result earns part of the points.' },
  { id: 'date', label: 'Date', hint: 'People pick the day it happens.' },
  { id: 'percentage', label: 'Percentage', hint: 'People predict a share from 0% to 100%.' },
  { id: 'ranking', label: 'Ranking', hint: 'People put 3 to 8 items in order.' },
  { id: 'custom', label: 'Custom options', hint: 'Your own options; you can mark several as right.' },
];
export const formatLabel = (f: PredictionFormat) => FORMATS.find((x) => x.id === f)?.label ?? f;

const half = (points: number) => Math.ceil(points / 2);

export function formatNumber(n: number, unit?: string | null): string {
  const text = Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return unit ? `${text} ${unit}` : text;
}

export function formatDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The scoring rule in plain words. It matches the server's scoring exactly. */
export function scoringRule(p: Shape): string {
  const c = p.config;
  const pts = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;
  switch (p.format) {
    case 'custom':
      return `${pts(p.points)} if your pick is one of the right answers.`;
    case 'exact_number':
      return c.tolerance
        ? `${pts(p.points)} for the exact number, ${pts(half(p.points))} if you are within ${formatNumber(c.tolerance, c.unit)}.`
        : `${pts(p.points)} for the exact number.`;
    case 'date':
      return c.tolerance_days
        ? `${pts(p.points)} for the exact day, ${pts(half(p.points))} within ${c.tolerance_days} ${c.tolerance_days === 1 ? 'day' : 'days'}.`
        : `${pts(p.points)} for the exact day.`;
    case 'percentage':
      return `${pts(p.points)} within ${c.tolerance ?? 5} points of the result, ${pts(half(p.points))} within ${2 * (c.tolerance ?? 5)}.`;
    case 'numeric_range':
      return `If the result lands in your range: ${pts(p.points)} for a single value, down to ${pts(Math.max(1, Math.round(p.points / 2)))} for the widest range (${formatNumber(c.max_width ?? 0, c.unit)}).`;
    case 'score':
      return `${pts(p.points)} for the exact score, ${pts(Math.round((p.points * (c.outcome_share ?? 30)) / 100))} for the right result.`;
    case 'ranking':
      return `Up to ${pts(p.points)}, shared equally across the ${c.items?.length ?? 0} places: you score for each item in its right place.`;
    default:
      return `${pts(p.points)} if you are right.`;
  }
}

function snap(v: number, min: number, step: number) {
  const s = Math.round((v - min) / step) * step + min;
  return Number(s.toFixed(6));
}

/** A sensible starting answer, so the input never starts empty or invalid. */
export function defaultAnswer(p: Pick<Prediction, 'format' | 'config'>): PredictionAnswer {
  const c = p.config;
  switch (p.format) {
    case 'exact_number': {
      const min = c.min ?? 0;
      return { value: snap((min + (c.max ?? 100)) / 2, min, c.step ?? 1) };
    }
    case 'numeric_range': {
      const min = c.min ?? 0;
      const max = c.max ?? 100;
      const mid = (min + max) / 2;
      const w = Math.min(c.max_width ?? (max - min) / 4, max - min) / 2;
      return { low: Math.max(min, snap(mid - w / 2, min, c.step ?? 1)), high: Math.min(max, snap(mid + w / 2, min, c.step ?? 1)) };
    }
    case 'percentage':
      return { value: 50 };
    case 'score':
      return { a: 0, b: 0 };
    case 'date':
      return { date: c.min_date ?? new Date().toISOString().slice(0, 10) };
    case 'ranking':
      return { order: (c.items ?? []).map((_, i) => i) };
    default:
      return {};
  }
}

/** Mirrors the server's checks for an answer. Null when it looks valid. */
export function answerProblem(p: Pick<Prediction, 'format' | 'config'>, a: PredictionAnswer): string | null {
  const c = p.config;
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  switch (p.format) {
    case 'exact_number':
      if (!num(a.value)) return 'Enter a number.';
      if (a.value! < (c.min ?? -Infinity) || a.value! > (c.max ?? Infinity)) return `Enter a number from ${formatNumber(c.min ?? 0)} to ${formatNumber(c.max ?? 0)}.`;
      return null;
    case 'numeric_range':
      if (!num(a.low) || !num(a.high)) return 'Enter both ends of your range.';
      if (a.low! > a.high!) return 'The start of the range must be lower than the end.';
      if (a.low! < (c.min ?? -Infinity) || a.high! > (c.max ?? Infinity)) return `Keep the range between ${formatNumber(c.min ?? 0)} and ${formatNumber(c.max ?? 0)}.`;
      if (a.high! - a.low! > (c.max_width ?? Infinity)) return `Your range can be at most ${formatNumber(c.max_width ?? 0, c.unit)} wide.`;
      return null;
    case 'percentage':
      return num(a.value) && a.value! >= 0 && a.value! <= 100 ? null : 'Pick a percentage from 0 to 100.';
    case 'score': {
      const ok = (x: unknown) => num(x) && Number.isInteger(x) && (x as number) >= 0 && (x as number) <= (c.max ?? 999);
      return ok(a.a) && ok(a.b) ? null : `Enter whole numbers from 0 to ${c.max ?? 999}.`;
    }
    case 'date':
      if (!a.date || !/^\d{4}-\d{2}-\d{2}$/.test(a.date)) return 'Pick a date.';
      if ((c.min_date && a.date < c.min_date) || (c.max_date && a.date > c.max_date)) return `Pick a date from ${formatDay(c.min_date!)} to ${formatDay(c.max_date!)}.`;
      return null;
    case 'ranking': {
      const n = c.items?.length ?? 0;
      const o = a.order ?? [];
      return o.length === n && new Set(o).size === n && o.every((i) => Number.isInteger(i) && i >= 0 && i < n) ? null : 'Put every item in order.';
    }
    default:
      return null;
  }
}

/** One line for an answer or a verified result, such as "India 2–1 Australia". */
export function describeAnswer(p: Pick<Prediction, 'format' | 'config' | 'options'>, a: PredictionAnswer | null, optionId?: string | null): string {
  const c = p.config;
  if (isChoiceFormat(p.format)) {
    const ids = a?.option_ids ?? (optionId ? [optionId] : []);
    return ids.map((id) => p.options.find((o) => o.id === id)?.text ?? '').filter(Boolean).join(', ');
  }
  if (!a) return '';
  switch (p.format) {
    case 'exact_number':
      return formatNumber(a.value ?? 0, c.unit);
    case 'percentage':
      return `${formatNumber(a.value ?? 0)}%`;
    case 'numeric_range':
      return a.value !== undefined ? formatNumber(a.value, c.unit) : `${formatNumber(a.low ?? 0)} to ${formatNumber(a.high ?? 0, c.unit)}`;
    case 'score':
      return `${c.team_a} ${a.a}–${a.b} ${c.team_b}`;
    case 'date':
      return a.date ? formatDay(a.date) : '';
    case 'ranking':
      return (a.order ?? []).map((i, k) => `${k + 1}. ${c.items?.[i] ?? ''}`).join('  ');
    default:
      return '';
  }
}

export function describeResult(p: Prediction): string {
  if (p.state !== 'resolved') return '';
  return describeAnswer(p, p.resolvedValue, p.resolvedOptionId);
}

/** How everyone predicted, in words. Never a forecast of the result. */
export function crowdSummary(p: Pick<Prediction, 'format' | 'config'>, crowd: Crowd | null): string | null {
  if (!crowd || crowd.n === 0) return null;
  const c = p.config;
  const people = `${crowd.n.toLocaleString('en-IN')} ${crowd.n === 1 ? 'prediction' : 'predictions'}`;
  if (crowd.kind === 'numbers' && crowd.median !== null) {
    const show = (v: number | string | null) =>
      v === null ? '' : p.format === 'date' ? formatDay(String(v)) : p.format === 'percentage' ? `${formatNumber(Number(v))}%` : formatNumber(Number(v), c.unit);
    return crowd.n < 4 ? `${people} so far. Middle answer: ${show(crowd.median)}.` : `${people}. Middle half between ${show(crowd.p25)} and ${show(crowd.p75)}; middle answer ${show(crowd.median)}.`;
  }
  if (crowd.kind === 'score') {
    const pct = (x: number) => Math.round((x / crowd.n) * 100);
    const top = crowd.top[0];
    return `${people}. ${c.team_a} win ${pct(crowd.a_win)}%, draw ${pct(crowd.draw)}%, ${c.team_b} win ${pct(crowd.b_win)}%.${top ? ` Most picked: ${top.a}–${top.b}.` : ''}`;
  }
  if (crowd.kind === 'ranking') {
    const order = crowd.avg_position.map((pos, i) => ({ i, pos })).sort((x, y) => x.pos - y.pos);
    return `${people}. Average order: ${order.map((x, k) => `${k + 1}. ${c.items?.[x.i] ?? ''}`).join('  ')}`;
  }
  return people;
}

/** Settings a new prediction of each format starts with in the admin editor. */
export function starterConfig(f: PredictionFormat): PredictionConfig {
  switch (f) {
    case 'exact_number':
      return { min: 0, max: 500, step: 1, unit: '', tolerance: 0 };
    case 'numeric_range':
      return { min: 0, max: 500, step: 1, unit: '', max_width: 100 };
    case 'percentage':
      return { tolerance: 5 };
    case 'score':
      return { team_a: '', team_b: '', max: 20, outcome_share: 30 };
    case 'date': {
      const today = new Date();
      const later = new Date(today.getTime() + 90 * 86400000);
      return { min_date: today.toISOString().slice(0, 10), max_date: later.toISOString().slice(0, 10), tolerance_days: 0 };
    }
    case 'ranking':
      return { items: ['', '', ''] };
    case 'range_choice':
      return { unit: '' };
    default:
      return {};
  }
}
