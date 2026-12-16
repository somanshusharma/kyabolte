import { AlertTriangle, BookOpen, ChevronRight, ExternalLink, Info } from 'lucide-react';
import { useState } from 'react';
import type { ContentBlock } from '../../types';
import { Sheet } from '../Sheet';

export type Tone = 'dark' | 'light';
const TONES = {
  dark: { text: 'text-white/90', muted: 'text-white/70', link: 'text-sun hover:text-white', card: 'bg-black/45 hover:bg-black/60' },
  light: { text: 'text-cocoa', muted: 'text-ink-300', link: 'text-brand-700 hover:text-cocoa', card: 'bg-ink-900 hover:bg-ink-700' },
};

/** One supporting block. Pictures have a fixed shape, so nothing moves when they load. */
export function BlockView({ block: b, tone = 'dark', expanded = false }: { block: ContentBlock; tone?: Tone; /** Inside a panel: long text is written out. */ expanded?: boolean }) {
  const t = TONES[tone];
  switch (b.type) {
    case 'context':
      return <p className={`text-sm leading-relaxed ${t.text}`}>{b.text}</p>;
    case 'read_more':
      return expanded ? (
        <div>
          <h3 className="font-display text-[17px] font-bold">{b.title}</h3>
          <p className={`mt-1 whitespace-pre-line text-[15px] leading-relaxed ${t.text}`}>{b.text}</p>
        </div>
      ) : (
        <ReadMore title={b.title} tone={tone}>
          <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed">{b.text}</p>
        </ReadMore>
      );
    case 'image':
      return (
        <figure>
          <img src={b.url} alt={b.alt ?? ''} loading="lazy" decoding="async" className="aspect-[2/1] w-full rounded-2xl bg-black/20 object-cover" />
          {b.caption && <figcaption className={`px-1 pt-1.5 text-xs ${t.muted}`}>{b.caption}</figcaption>}
        </figure>
      );
    case 'gallery':
      return (
        <div className="no-scrollbar -mx-1 flex snap-x gap-2 overflow-x-auto overscroll-x-contain px-1" role="list" aria-label="Photos">
          {b.images.map((img, i) => (
            <img key={i} role="listitem" src={img.url} alt={img.alt ?? ''} loading="lazy" decoding="async" className="h-28 w-40 shrink-0 snap-start rounded-xl bg-black/20 object-cover" />
          ))}
        </div>
      );
    case 'sources':
      return (
        <div className={`text-xs leading-relaxed ${t.muted}`}>
          <span className="font-semibold">Sources: </span>
          {b.items.map((s, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className={`inline-flex items-center gap-0.5 font-medium underline-offset-2 hover:underline ${t.link}`}>
                {s.label}
                <ExternalLink size={11} aria-hidden />
              </a>
            </span>
          ))}
        </div>
      );
    case 'note': {
      const Icon = b.tone === 'warning' ? AlertTriangle : Info;
      return (
        <p className={`flex gap-1.5 text-xs leading-relaxed ${t.muted}`}>
          <Icon size={13} className={`mt-0.5 shrink-0 ${b.tone === 'warning' && tone === 'dark' ? 'text-sun' : ''}`} aria-hidden />
          <span>{b.text}</span>
        </p>
      );
    }
    default:
      return null;
  }
}

/**
 * Supporting content under a question, in the order the admin set. Disabled
 * blocks are skipped. Polls made before blocks existed still show their
 * context text, so nothing that was visible before disappears. With
 * `collapsed`, everything sits behind one button (for slides that are too full).
 */
export function ContentBlocks({
  blocks,
  legacyContext,
  tone = 'dark',
  collapsed = false,
}: {
  blocks: ContentBlock[];
  legacyContext?: string | null;
  /** 'dark' over a photo, video or colour; 'light' on a cream panel. */
  tone?: Tone;
  collapsed?: boolean;
}) {
  const shown = blocks.filter((b) => b.enabled);
  if (shown.length === 0 && !legacyContext) return null;
  const list: ContentBlock[] = shown.length ? shown : [{ id: 'context', type: 'context', enabled: true, text: legacyContext! }];

  if (collapsed) {
    return (
      <div className="mt-2.5">
        <ReadMore title="Read more" tone={tone}>
          <div className="mt-3 flex flex-col gap-4">
            {list.map((b) => (
              <BlockView key={b.id} block={b} tone="light" expanded />
            ))}
          </div>
        </ReadMore>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-col gap-2.5">
      {list.map((b) => (
        <BlockView key={b.id} block={b} tone={tone} />
      ))}
    </div>
  );
}

/** Opens longer text in a panel, so the slide keeps its size. */
export function ReadMore({ title, tone, children }: { title: string; tone: Tone; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const t = TONES[tone];
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`flex min-h-11 w-full items-center gap-2 rounded-2xl px-3.5 text-left text-sm font-semibold ${t.card} ${t.text}`}
      >
        <BookOpen size={16} className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronRight size={17} className="shrink-0" aria-hidden />
      </button>
      {open && (
        <Sheet title={title} onClose={() => setOpen(false)}>
          {children}
        </Sheet>
      )}
    </>
  );
}
