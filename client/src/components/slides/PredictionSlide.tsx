import { ChevronDown, Clock, ExternalLink, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatLabel } from '../../lib/predictFormats';
import { formatCount, formatDateTime } from '../../lib/util';
import type { Prediction } from '../../types';
import { PredictionPlay } from '../predict/PredictionPlay';
import { ContentBlocks } from './ContentBlocks';

/**
 * A prediction in the feed. It plays in place; the points are free and have
 * no cash value, and that is said on the slide itself.
 */
export function PredictionSlide({
  p,
  onUpdate,
  onRefresh,
  onNext,
  progress,
}: {
  p: Prediction;
  onUpdate: (p: Prediction) => void;
  onRefresh: () => void;
  onNext: () => void;
  progress: { index: number; total: number };
}) {
  const railButton = 'grid h-11 w-11 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60';
  return (
    <article className="relative h-full w-full overflow-hidden bg-lagoon-deep text-white lg:mx-auto lg:max-w-[440px] lg:rounded-[32px]" data-layout="prediction">
      <Target aria-hidden size={320} strokeWidth={0.8} className="absolute -right-24 top-20 text-mint opacity-[0.08]" />
      <div className="no-scrollbar relative flex h-full flex-col overflow-y-auto px-5 pb-[84px] pr-[72px] pt-[128px] lg:pb-7 lg:pt-8">
        <div className="mt-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="rounded-full bg-sun px-3 py-1.5 text-cocoa">Prediction · up to {p.points} points</span>
            {p.category && <span className="rounded-full bg-cream px-3 py-1.5 text-cocoa">{p.category.name}</span>}
          </div>
          <h2 className="mt-4 font-display text-[28px] font-extrabold leading-[1.1] tracking-tight text-cream sm:text-[32px]">{p.question}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-lagoon-mist">
            <span className="flex items-center gap-1">
              <Clock size={13} aria-hidden /> {p.state === 'open' ? `Closes ${formatDateTime(p.closesAt)}` : p.state === 'resolved' ? 'Result announced' : 'Closed'}
            </span>
            <span>· {formatLabel(p.format)}</span>
            {p.entries > 0 && <span>· {formatCount(p.entries)} {p.entries === 1 ? 'prediction' : 'predictions'}</span>}
          </p>
          {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" decoding="async" className="mt-3 max-h-40 w-full rounded-2xl object-cover" />}
          {p.details && <p className="mt-3 text-sm leading-relaxed text-white/90">{p.details}</p>}
          <ContentBlocks blocks={p.contentBlocks} />

          <div className="mt-4 rounded-3xl bg-cream p-4 shadow-xl">
            <PredictionPlay key={p.id} p={p} onUpdate={onUpdate} onRefresh={onRefresh} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-lagoon-mist">
            Free to play. Points have no cash value.{' '}
            <Link to={`/predict/${p.slug}`} className="inline-flex items-center gap-0.5 font-semibold text-cream underline-offset-2 hover:underline">
              Full details <ExternalLink size={11} aria-hidden />
            </Link>
          </p>
        </div>
      </div>

      <div className="absolute bottom-[92px] right-2.5 z-10 flex flex-col items-center gap-3 lg:bottom-8">
        <span className="rounded-full bg-black/40 px-2 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur" aria-label={`Item ${progress.index} of ${progress.total}`}>
          {progress.index}/{progress.total}
        </span>
        <span className="flex flex-col items-center gap-1 text-[11px] font-semibold text-white">
          <button type="button" onClick={onNext} aria-label="Next" className={railButton}>
            <ChevronDown size={23} />
          </button>
          Next
        </span>
      </div>
    </article>
  );
}
