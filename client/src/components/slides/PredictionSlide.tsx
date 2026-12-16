import { ChevronDown, Clock, ExternalLink, Lock, Target } from 'lucide-react';
import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatLabel } from '../../lib/predictFormats';
import { formatCount, formatDateTime } from '../../lib/util';
import type { ContentBlock, Prediction } from '../../types';
import { PredictionPlay, hasPredicted } from '../predict/PredictionPlay';
import { Sheet } from '../Sheet';
import { ContentBlocks } from './ContentBlocks';
import { TestChip } from './SlideBack';
import { useFit } from './useFit';

/**
 * A prediction in the feed. It plays in place, or in a panel when the screen
 * is too small for its input. Once made, the panel shows the recorded call and
 * keeps showing it; the result appears only when it has been verified.
 */
export const PredictionSlide = memo(function PredictionSlide({
  p,
  onUpdate,
  onRefresh,
  onGo,
  index,
  total,
}: {
  p: Prediction;
  onUpdate: (p: Prediction) => void;
  onRefresh: (slug: string) => void;
  onGo: (index: number) => void;
  index: number;
  total: number;
}) {
  const predicted = hasPredicted(p);
  const [justPredicted, setJustPredicted] = useState(false);
  const [open, setOpen] = useState(false);
  const { ref, level } = useFit(`${p.id}|${predicted}`);
  const tight = level > 0;
  const inPanel = level > 1 && p.state === 'open' && !predicted;

  const update = (next: Prediction) => {
    if (!predicted && hasPredicted(next)) setJustPredicted(true);
    setOpen(false);
    onUpdate(next);
  };
  // On a full slide the details join the other supporting text behind "Read more".
  const details: ContentBlock[] = p.details ? [{ id: 'details', type: 'context', enabled: true, text: p.details }] : [];

  return (
    <article className="relative h-full w-full overflow-hidden bg-lagoon-deep text-white lg:mx-auto lg:max-w-[440px] lg:rounded-[32px]" data-layout="prediction" data-predicted={predicted}>
      <Target aria-hidden size={320} strokeWidth={0.8} className="absolute -right-24 top-20 text-mint opacity-[0.08]" />
      <div ref={ref} className={`no-scrollbar relative flex h-full flex-col overflow-y-auto px-5 pb-[76px] pr-[72px] lg:pb-7 ${tight ? 'pt-[116px] lg:pt-5' : 'pt-[128px] lg:pt-8'}`}>
        <div className="mt-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-sun px-3 py-1.5 text-cocoa">Prediction · up to {p.points} points</span>
            {p.isTest && <TestChip />}
            {p.category && !tight && <span className="rounded-full bg-cream px-3 py-1.5 text-cocoa">{p.category.name}</span>}
          </div>
          <h2 className={`font-display font-extrabold tracking-tight text-cream ${tight ? 'mt-2.5 text-[21px] leading-[1.15]' : 'mt-4 text-[28px] leading-[1.1] sm:text-[32px]'}`}>{p.question}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-lagoon-mist">
            <span className="flex items-center gap-1">
              <Clock size={13} aria-hidden /> {p.state === 'open' ? `Closes ${formatDateTime(p.closesAt)}` : p.state === 'resolved' ? 'Result announced' : 'Closed'}
            </span>
            <span>· {formatLabel(p.format)}</span>
            {p.entries > 0 && (
              <span>
                · {formatCount(p.entries)} {p.entries === 1 ? 'prediction' : 'predictions'}
              </span>
            )}
          </p>
          {p.imageUrl && <img src={p.imageUrl} alt="" decoding="async" className={`mt-3 w-full rounded-2xl bg-black/20 object-cover ${tight ? 'h-20' : 'h-36'}`} />}
          {tight ? (
            <ContentBlocks blocks={[...details, ...p.contentBlocks]} collapsed />
          ) : (
            <>
              {p.details && <p className="mt-3 text-sm leading-relaxed text-white/90">{p.details}</p>}
              <ContentBlocks blocks={p.contentBlocks} />
            </>
          )}

          {inPanel ? (
            <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-3xl bg-cream px-4 text-[16px] font-bold text-cocoa hover:bg-white">
              <Lock size={17} aria-hidden /> Make your prediction
            </button>
          ) : (
            <div className={`rounded-3xl bg-cream shadow-lg ${tight ? 'mt-2.5 p-3' : 'mt-4 p-4'}`}>
              <div key={predicted ? 'after' : 'before'} className={justPredicted ? 'turn-in' : undefined}>
                <PredictionPlay p={p} onUpdate={update} onRefresh={() => onRefresh(p.slug)} />
              </div>
            </div>
          )}
          <p className={`text-xs leading-relaxed text-lagoon-mist ${tight ? 'mt-2' : 'mt-3'}`}>
            Free to play. Points have no cash value.{' '}
            <Link to={`/predict/${p.slug}`} className="inline-flex items-center gap-0.5 font-semibold text-cream underline-offset-2 hover:underline">
              Full details <ExternalLink size={11} aria-hidden />
            </Link>
          </p>
        </div>
      </div>

      {open && (
        <Sheet title={p.question} onClose={() => setOpen(false)}>
          <div className="mt-4">
            <PredictionPlay p={p} onUpdate={update} onRefresh={() => onRefresh(p.slug)} />
          </div>
        </Sheet>
      )}

      <div className="absolute bottom-[84px] right-2.5 z-10 flex flex-col items-center gap-3 lg:bottom-8">
        <span className="rounded-full bg-black/45 px-2 py-1 text-[11px] font-semibold tabular-nums text-white" aria-label={`Item ${index + 1} of ${total}`}>
          {index + 1}/{total}
        </span>
        <span className="flex flex-col items-center gap-1 text-[11px] font-semibold text-white">
          <button type="button" onClick={() => onGo(index + 1)} aria-label="Next" className="grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65">
            <ChevronDown size={23} />
          </button>
          Next
        </span>
      </div>
    </article>
  );
});
