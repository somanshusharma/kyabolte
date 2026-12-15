import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { formatCount } from '../lib/util';

/**
 * Small SVG charts for the admin dashboard. No chart library.
 *
 * Categorical colours, in this fixed order, were checked with the dataviz
 * palette validator against the white card surface (lightness band, chroma,
 * colour-blind separation, normal-vision separation). Orange, yellow and pink
 * sit under 3:1 contrast, so every chart with several series also has a
 * legend and a "Show as table" view. Text never uses a series colour.
 */
export const SERIES = ['#00a08a', '#f47230', '#257de0', '#f2a600', '#6a4ce2', '#ee7fac'];
export const seriesColor = (i: number) => SERIES[i % SERIES.length];

const GRID = '#e7e5e4'; // stone-200
const AXIS_TEXT = '#78716c'; // stone-500
const SURFACE = '#ffffff';

export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e7) return `${+(n / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `${+(n / 1e5).toFixed(1)}L`;
  if (a >= 1e4) return `${+(n / 1e3).toFixed(0)}K`;
  return formatCount(Math.round(n * 10) / 10);
}

/** Round axis ticks from zero to a little past max. */
function ticks(max: number, count = 4, percent = false): number[] {
  if (percent) return [0, 25, 50, 75, 100];
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1000) / 1000);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-stone-700">
      {items.map((it) => (
        <li key={it.label} className="flex min-w-0 items-center gap-1.5">
          <svg width="16" height="8" aria-hidden className="shrink-0">
            <line x1="1" y1="4" x2="15" y2="4" stroke={it.color} strokeWidth="3" strokeLinecap="round" strokeDasharray={it.dashed ? '3 3' : undefined} />
          </svg>
          <span className="truncate">{it.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** A hidden-by-default table of the same numbers, for screen readers, print and exact reading. */
export function TableView({ columns, rows, caption }: { columns: string[]; rows: (string | number)[][]; caption: string }) {
  return (
    <details className="mt-2 text-sm print:open">
      <summary className="inline-flex min-h-10 cursor-pointer items-center font-semibold text-stone-600 hover:text-cocoa">Show as table</summary>
      <div className="mt-2 max-h-80 overflow-auto rounded-xl border border-stone-200">
        <table className="w-full text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 bg-stone-50">
            <tr>{columns.map((c) => <th key={c} scope="col" className="px-3 py-2 font-semibold text-stone-600">{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-stone-100">
                {r.map((v, j) => <td key={j} className={`px-3 py-1.5 ${j > 0 ? 'tabular-nums' : ''}`}>{typeof v === 'number' ? formatCount(v) : v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  // Flip to the left of the pointer in the right half so it never runs off the card.
  const right = x > width / 2;
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute top-1 z-10 min-w-36 max-w-64 rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-cocoa shadow-lg"
      style={right ? { right: width - x + 12 } : { left: x + 12 }}
    >
      {children}
    </div>
  );
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const observer = useRef<ResizeObserver | null>(null);
  const attach = (el: HTMLDivElement | null) => {
    (ref as { current: HTMLDivElement | null }).current = el;
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.round(e.contentRect.width))));
    observer.current.observe(el);
  };
  return { attach, width };
}

export interface LineSeries {
  label: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}

/**
 * Lines over time on one axis, with a crosshair and a tooltip listing every
 * series at the hovered point. `null` leaves a gap (no data in that bucket).
 */
export function LineChart({
  labels,
  series,
  height = 220,
  percent = false,
  area = false,
  formatValue = (v: number) => (percent ? `${v.toFixed(1)}%` : formatCount(v)),
  ariaLabel,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
  percent?: boolean;
  area?: boolean;
  formatValue?: (v: number) => string;
  ariaLabel: string;
}) {
  const { attach, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const clip = useId();
  const pad = { top: 10, right: 12, bottom: 26, left: 44 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const max = Math.max(1, ...series.flatMap((s) => s.values.filter((v): v is number => v != null)));
  const yTicks = ticks(max, 4, percent);
  const top = yTicks[yTicks.length - 1];
  const n = labels.length;
  const x = (i: number) => pad.left + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
  const y = (v: number) => pad.top + h - (v / top) * h;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 80))));

  const paths = useMemo(
    () =>
      series.map((s) => {
        let d = '';
        let fill = '';
        let run: number[] = [];
        const flushRun = () => {
          if (run.length > 1 && area) fill += `M${x(run[0])},${y(0)}` + run.map((i) => `L${x(i)},${y(s.values[i] as number)}`).join('') + `L${x(run[run.length - 1])},${y(0)}Z`;
          run = [];
        };
        s.values.forEach((v, i) => {
          if (v == null) {
            flushRun();
            return;
          }
          d += `${run.length ? 'L' : 'M'}${x(i)},${y(v)}`;
          run.push(i);
        });
        flushRun();
        return { d, fill };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, width, height, top, n],
  );

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const i = n <= 1 ? 0 : Math.round((px / box.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  // Lone points (a value with no neighbour) need a dot or they would be invisible.
  const lone = (s: LineSeries, i: number) => s.values[i] != null && (i === 0 || s.values[i - 1] == null) && (i === n - 1 || s.values[i + 1] == null);

  return (
    <div ref={attach} className="relative w-full select-none">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block">
        <defs>
          <clipPath id={clip}><rect x={pad.left} y={pad.top - 4} width={w} height={h + 8} /></clipPath>
        </defs>
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + w} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{percent ? `${t}%` : compact(t)}</text>
          </g>
        ))}
        {labels.map((l, i) => (i % every === 0 || i === n - 1) && (n - 1 - i >= every / 2 || i === n - 1) ? (
          <text key={i} x={x(i)} y={height - 8} textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'} fontSize="11" fill={AXIS_TEXT}>{l}</text>
        ) : null)}
        <g clipPath={`url(#${clip})`}>
          {area && paths.map((p, si) => <path key={`a${si}`} d={p.fill} fill={series[si].color} opacity={0.1} />)}
          {paths.map((p, si) => (
            <path key={si} d={p.d} fill="none" stroke={series[si].color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={series[si].dashed ? '5 4' : undefined} />
          ))}
          {series.map((s, si) => s.values.map((v, i) => (v != null && lone(s, i) ? <circle key={`${si}-${i}`} cx={x(i)} cy={y(v)} r={4} fill={s.color} stroke={SURFACE} strokeWidth={2} /> : null)))}
        </g>
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.top} y2={pad.top + h} stroke={AXIS_TEXT} strokeWidth={1} />
            {series.map((s, si) => (s.values[hover] != null ? <circle key={si} cx={x(hover)} cy={y(s.values[hover] as number)} r={5} fill={s.color} stroke={SURFACE} strokeWidth={2} /> : null))}
          </g>
        )}
        <rect x={pad.left - 6} y={0} width={w + 12} height={height} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover != null && (
        <Tooltip x={x(hover)} width={width}>
          <p className="mb-1 font-semibold">{labels[hover]}</p>
          {series.map((s) => (
            <p key={s.label} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="truncate text-stone-600">{s.label}</span>
              </span>
              <span className="font-semibold tabular-nums">{s.values[hover] == null ? '–' : formatValue(s.values[hover] as number)}</span>
            </p>
          ))}
        </Tooltip>
      )}
    </div>
  );
}

/** One series of columns over time (counts per bucket), with a hover tooltip per column. */
export function ColumnChart({
  labels,
  values,
  height = 200,
  color = SERIES[0],
  unit,
  ariaLabel,
  tooltipLabels,
}: {
  labels: string[];
  values: number[];
  height?: number;
  color?: string;
  unit: [string, string];
  ariaLabel: string;
  tooltipLabels?: string[];
}) {
  const { attach, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { top: 10, right: 8, bottom: 26, left: 44 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const n = Math.max(1, values.length);
  const yTicks = ticks(Math.max(1, ...values));
  const top = yTicks[yTicks.length - 1];
  const band = w / n;
  const bar = Math.max(1, Math.min(24, band - 2));
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 80))));
  const y = (v: number) => pad.top + h - (v / top) * h;

  return (
    <div ref={attach} className="relative w-full select-none">
      <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block">
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={pad.left + w} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="11" fill={AXIS_TEXT}>{compact(t)}</text>
          </g>
        ))}
        {values.map((v, i) => {
          const cx = pad.left + band * i + band / 2;
          const bh = v > 0 ? Math.max(2, (v / top) * h) : 0;
          const r = Math.min(4, bar / 2, bh);
          const x0 = cx - bar / 2;
          const y0 = pad.top + h - bh;
          // Rounded at the data end, square on the baseline.
          const d = bh > 0 ? `M${x0},${pad.top + h}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + bar - r}Q${x0 + bar},${y0} ${x0 + bar},${y0 + r}V${pad.top + h}Z` : '';
          return (
            <g key={i}>
              {d && <path d={d} fill={color} opacity={hover == null || hover === i ? 1 : 0.55} />}
              {(i % every === 0 || i === n - 1) && (n - 1 - i >= every / 2 || i === n - 1) && (
                <text x={cx} y={height - 8} textAnchor={n > 1 && i === 0 ? 'start' : n > 1 && i === n - 1 ? 'end' : 'middle'} fontSize="11" fill={AXIS_TEXT}>{labels[i]}</text>
              )}
              <rect x={pad.left + band * i} y={pad.top} width={band} height={h} fill="transparent" onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)} onPointerLeave={() => setHover(null)} />
            </g>
          );
        })}
      </svg>
      {hover != null && (
        <Tooltip x={pad.left + band * hover + band / 2} width={width}>
          <p className="font-semibold">{(tooltipLabels ?? labels)[hover]}</p>
          <p className="tabular-nums">{formatCount(values[hover])} {values[hover] === 1 ? unit[0] : unit[1]}</p>
        </Tooltip>
      )}
    </div>
  );
}

/** Ranked horizontal bars for one measure, value at the tip. */
export function BarList({ items, max, format = formatCount, color = SERIES[0] }: { items: { label: ReactNode; value: number; key: string; title?: string }[]; max?: number; format?: (v: number) => string; color?: string }) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((it) => (
        <li key={it.key} title={it.title}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-stone-700">{it.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-cocoa">{format(it.value)}</span>
          </div>
          <div className="mt-1 h-2 w-full rounded-full bg-stone-100">
            <div className="h-2 rounded-full" style={{ width: `${top ? Math.max(it.value > 0 ? 1.5 : 0, (it.value / top) * 100) : 0}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Funnel: each step's bar is its share of the first step; the drop from the
 * previous step is written beside it.
 */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const first = steps[0]?.value ?? 0;
  return (
    <ol className="space-y-3">
      {steps.map((s, i) => {
        const share = first ? (s.value / first) * 100 : 0;
        const prev = i > 0 ? steps[i - 1].value : 0;
        const kept = i > 0 && prev ? (s.value / prev) * 100 : null;
        return (
          <li key={s.label}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className="font-medium text-cocoa">{s.label}</span>
              <span className="tabular-nums text-stone-600">
                <b className="text-cocoa">{formatCount(s.value)}</b>
                {i > 0 && first > 0 && <> · {share.toFixed(1)}% of all</>}
                {kept != null && <> · {kept.toFixed(1)}% of previous step</>}
              </span>
            </div>
            <div className="mt-1 h-3 w-full rounded-full bg-stone-100">
              <div className="h-3 rounded-full" style={{ width: `${Math.max(s.value > 0 ? 1 : 0, share || (i === 0 && first ? 100 : 0))}%`, background: SERIES[0] }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Part-to-whole across a handful of options, as one segmented bar with a 2px gap between segments. */
export function ShareBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return <div className="h-3 w-full rounded-full bg-stone-100" />;
  return (
    <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${((p.value / total) * 100).toFixed(1)}%`).join(', ')}>
      {parts.filter((p) => p.value > 0).map((p) => <div key={p.label} title={`${p.label}: ${((p.value / total) * 100).toFixed(1)}%`} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />)}
    </div>
  );
}
