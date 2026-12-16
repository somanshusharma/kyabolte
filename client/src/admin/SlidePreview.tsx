import { Monitor, Smartphone } from 'lucide-react';
import { useState, type ReactNode } from 'react';

/**
 * A live, non-interactive preview of a slide as a phone or a desktop shows
 * it. The slide is "inert": nothing in it can be clicked, so a preview can
 * never cast a vote or submit a prediction.
 */
export function SlidePreview({ children, note, side, onSide }: { children: ReactNode; note?: ReactNode; side?: 'front' | 'back'; onSide?: (side: 'front' | 'back') => void }) {
  const [device, setDevice] = useState<'phone' | 'desktop'>('phone');
  const tab = (on: boolean) =>
    `inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${on ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'}`;
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-stone-700">Preview</p>
        <div className="flex gap-1" role="group" aria-label="Preview size">
          <button type="button" aria-pressed={device === 'phone'} onClick={() => setDevice('phone')} className={tab(device === 'phone')}>
            <Smartphone size={15} /> Phone
          </button>
          <button type="button" aria-pressed={device === 'desktop'} onClick={() => setDevice('desktop')} className={tab(device === 'desktop')}>
            <Monitor size={15} /> Desktop
          </button>
        </div>
      </div>
      {onSide && (
        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1" role="group" aria-label="Side shown">
          {(['front', 'back'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={side === s} onClick={() => onSide(s)} className={`min-h-9 rounded-lg text-sm font-semibold ${side === s ? 'bg-white text-cocoa shadow-sm' : 'text-stone-600'}`}>
              {s === 'front' ? 'Question' : 'After voting'}
            </button>
          ))}
        </div>
      )}
      <div className={`flex justify-center overflow-hidden rounded-xl ${device === 'desktop' ? 'bg-ink-900 px-6 py-5' : 'bg-stone-100 py-4'}`}>
        <div
          ref={(el) => el?.setAttribute('inert', '')}
          aria-label="Slide preview"
          className={`relative overflow-hidden ${device === 'phone' ? 'h-[640px] w-[320px] rounded-[36px] border-[6px] border-stone-900' : 'h-[600px] w-[400px] rounded-[28px] shadow-xl'}`}
        >
          {children}
        </div>
      </div>
      <p className="mt-2 text-xs text-stone-500">{note ?? 'Not saved yet. Votes and counts in the preview are empty on purpose.'}</p>
    </div>
  );
}
