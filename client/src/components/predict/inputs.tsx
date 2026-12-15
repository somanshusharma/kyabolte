import { ArrowDown, ArrowUp, GripVertical, Minus, Plus } from 'lucide-react';
import { useRef, useState } from 'react';
import { formatNumber } from '../../lib/predictFormats';
import type { PredictionAnswer, PredictionConfig } from '../../types';

/**
 * Inputs for the answer formats. They hold no state of their own beyond
 * dragging: the parent owns the answer and the server validates it.
 */

const field =
  'min-h-12 w-full rounded-xl border border-ink-600 bg-white px-3 text-center font-display text-2xl font-extrabold tabular-nums text-cocoa focus:border-brand-500 focus:outline-none disabled:opacity-60';
const stepBtn = 'grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-ink-700 text-cocoa hover:bg-ink-600 disabled:opacity-40';

const decimals = (step: number) => (String(step).split('.')[1] ?? '').length;
const round = (n: number, step: number) => Number(n.toFixed(decimals(step)));
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** A number with − and + buttons and a slider. Used for exact numbers and percentages. */
export function NumberInput({
  value,
  onChange,
  min,
  max,
  step,
  unit,
  label,
  disabled,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min: number;
  max: number;
  step: number;
  unit?: string | null;
  label: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : value === undefined ? '' : String(value);
  const set = (n: number) => {
    const v = round(clamp(n, min, max), step);
    onChange(v);
    setText(String(v));
  };
  return (
    <div>
      <div className="flex items-center gap-2">
        <button type="button" className={stepBtn} disabled={disabled || (value ?? min) <= min} onClick={() => set((value ?? min) - step)} aria-label={`Lower by ${step}`}>
          <Minus size={20} />
        </button>
        <label className="relative flex-1">
          <span className="sr-only">{label}</span>
          <input
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step={step}
            value={shown}
            disabled={disabled}
            onFocus={() => {
              setText(value === undefined ? '' : String(value));
              setFocused(true);
            }}
            onBlur={() => setFocused(false)}
            onChange={(e) => {
              setText(e.target.value);
              const n = e.target.value === '' ? undefined : Number(e.target.value);
              onChange(n === undefined || Number.isNaN(n) ? undefined : n);
            }}
            className={`${field} ${unit ? 'pr-14' : ''}`}
          />
          {unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-300">{unit}</span>}
        </label>
        <button type="button" className={stepBtn} disabled={disabled || (value ?? min) >= max} onClick={() => set((value ?? min) + step)} aria-label={`Raise by ${step}`}>
          <Plus size={20} />
        </button>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value ?? min}
        disabled={disabled}
        onChange={(e) => set(Number(e.target.value))}
        aria-label={`${label} slider`}
        className="mt-3 w-full accent-[var(--color-brand-500)]"
      />
      <div className="flex justify-between text-xs tabular-nums text-ink-300">
        <span>{formatNumber(min, unit)}</span>
        <span>{formatNumber(max, unit)}</span>
      </div>
    </div>
  );
}

/** A low and high value. The narrower the range, the more it can earn. */
export function RangeInput({ answer, onChange, config, disabled }: { answer: PredictionAnswer; onChange: (a: PredictionAnswer) => void; config: PredictionConfig; disabled?: boolean }) {
  const min = config.min ?? 0;
  const max = config.max ?? 100;
  const step = config.step ?? 1;
  const width = answer.low !== undefined && answer.high !== undefined ? round(answer.high - answer.low, step) : null;
  const num = (v: string) => (v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-ink-300">From</span>
          <input type="number" inputMode="decimal" min={min} max={max} step={step} value={answer.low ?? ''} disabled={disabled} onChange={(e) => onChange({ ...answer, low: num(e.target.value) })} className={field} />
        </label>
        <span className="pb-3 font-display text-xl font-extrabold text-ink-300" aria-hidden>
          –
        </span>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-ink-300">To</span>
          <input type="number" inputMode="decimal" min={min} max={max} step={step} value={answer.high ?? ''} disabled={disabled} onChange={(e) => onChange({ ...answer, high: num(e.target.value) })} className={field} />
        </label>
      </div>
      <p className="mt-2 text-xs text-ink-300">
        Between {formatNumber(min)} and {formatNumber(max, config.unit)}; at most {formatNumber(config.max_width ?? max - min, config.unit)} wide.
        {width !== null && width >= 0 && <span className="font-semibold text-cocoa"> Your range: {formatNumber(width, config.unit)} wide.</span>}
      </p>
    </div>
  );
}

/** A score for each side. */
export function ScoreInput({ answer, onChange, config, disabled }: { answer: PredictionAnswer; onChange: (a: PredictionAnswer) => void; config: PredictionConfig; disabled?: boolean }) {
  const max = config.max ?? 20;
  const side = (key: 'a' | 'b', name: string | undefined) => {
    const v = answer[key] ?? 0;
    const set = (n: number) => onChange({ ...answer, [key]: clamp(n, 0, max) });
    return (
      <div className="flex flex-col items-center gap-2 rounded-2xl bg-ink-900 p-3">
        <span className="line-clamp-2 min-h-10 text-center text-sm font-semibold leading-tight">{name}</span>
        <button type="button" className={stepBtn} disabled={disabled || v >= max} onClick={() => set(v + 1)} aria-label={`${name} plus one`}>
          <Plus size={20} />
        </button>
        <span className="font-display text-5xl font-extrabold tabular-nums" aria-live="polite" aria-label={`${name}: ${v}`}>
          {v}
        </span>
        <button type="button" className={stepBtn} disabled={disabled || v <= 0} onClick={() => set(v - 1)} aria-label={`${name} minus one`}>
          <Minus size={20} />
        </button>
      </div>
    );
  };
  return (
    <div className="grid grid-cols-2 gap-3">
      {side('a', config.team_a)}
      {side('b', config.team_b)}
    </div>
  );
}

/** A day within the allowed window. */
export function DateInput({ answer, onChange, config, disabled }: { answer: PredictionAnswer; onChange: (a: PredictionAnswer) => void; config: PredictionConfig; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="sr-only">Your date</span>
      <input
        type="date"
        min={config.min_date}
        max={config.max_date}
        value={answer.date ?? ''}
        disabled={disabled}
        onChange={(e) => onChange({ date: e.target.value || undefined })}
        className={`${field} text-xl`}
      />
    </label>
  );
}

/**
 * Put items in order: drag the handle, or use the arrow buttons (which also
 * work with a keyboard and screen reader).
 */
export function RankOrder({ order, items, onChange, disabled }: { order: number[]; items: string[]; onChange: (order: number[]) => void; disabled?: boolean }) {
  const list = useRef<HTMLOListElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };

  function onPointerDown(e: React.PointerEvent, index: number) {
    if (disabled) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging(index);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (dragging === null || !list.current) return;
    const rows = Array.from(list.current.children) as HTMLElement[];
    for (let i = 0; i < rows.length; i++) {
      const box = rows[i].getBoundingClientRect();
      if (i !== dragging && e.clientY > box.top && e.clientY < box.bottom) {
        const mid = box.top + box.height / 2;
        if ((i < dragging && e.clientY < mid) || (i > dragging && e.clientY > mid)) {
          move(dragging, i);
          setDragging(i);
        }
        break;
      }
    }
  }

  return (
    <ol ref={list} className="flex flex-col gap-2" onPointerMove={onPointerMove} onPointerUp={() => setDragging(null)} onPointerCancel={() => setDragging(null)}>
      {order.map((item, i) => (
        <li
          key={item}
          className={`flex items-center gap-2 rounded-2xl border bg-white py-1.5 pl-1.5 pr-1.5 transition-shadow ${dragging === i ? 'border-brand-500 shadow-lg' : 'border-ink-600'}`}
        >
          <span
            onPointerDown={(e) => onPointerDown(e, i)}
            className={`grid h-11 w-8 shrink-0 touch-none place-items-center text-ink-300 ${disabled ? '' : 'cursor-grab active:cursor-grabbing'}`}
            aria-hidden
          >
            <GripVertical size={18} />
          </span>
          <span className="slab-key bg-cocoa text-cream">{i + 1}</span>
          <span className="min-w-0 flex-1 text-[15px] font-semibold leading-tight">{items[item]}</span>
          <button type="button" disabled={disabled || i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${items[item]} up`} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-ink-700 disabled:opacity-30">
            <ArrowUp size={18} />
          </button>
          <button type="button" disabled={disabled || i === order.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${items[item]} down`} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-ink-700 disabled:opacity-30">
            <ArrowDown size={18} />
          </button>
        </li>
      ))}
    </ol>
  );
}

const CONFIDENCE = [50, 60, 70, 80, 90, 100];
const confidenceWord = (c: number) => (c === 50 ? 'Coin flip' : c <= 70 ? 'Leaning' : c <= 90 ? 'Fairly sure' : 'Certain');

/** How sure you are. Shown with your call only; it does not change your points. */
export function ConfidenceMeter({ value, onChange, disabled }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="flex w-full items-baseline justify-between text-sm font-semibold">
        How sure are you?
        <span className="text-xs font-medium text-ink-300">{value ? `${value}% · ${confidenceWord(value)}` : 'Optional'}</span>
      </legend>
      <div className="mt-2 grid grid-cols-6 gap-1" role="radiogroup" aria-label="Confidence">
        {CONFIDENCE.map((c) => {
          const on = value !== null && c <= value;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={value === c}
              aria-label={`${c}%`}
              onClick={() => onChange(value === c ? null : c)}
              className={`h-9 rounded-lg text-xs font-bold tabular-nums transition-colors ${on ? 'bg-brand-500 text-cocoa' : 'bg-ink-700 text-ink-300 hover:bg-ink-600'}`}
            >
              {c}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-ink-300">Shown next to your call. It does not change your points.</p>
    </fieldset>
  );
}

export { confidenceWord };
