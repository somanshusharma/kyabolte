import { AlertTriangle, ChevronDown, ExternalLink, Info } from 'lucide-react';
import { useState } from 'react';
import type { ContentBlock } from '../../types';

/**
 * Supporting content under a question, in the order the admin set. Disabled
 * blocks are skipped. Polls made before blocks existed still show their
 * context text, so nothing that was visible before disappears.
 */
export function ContentBlocks({
  blocks,
  legacyContext,
  tone = 'dark',
}: {
  blocks: ContentBlock[];
  legacyContext?: string | null;
  /** 'dark' over a photo, video or colour; 'light' on a cream panel. */
  tone?: 'dark' | 'light';
}) {
  const shown = blocks.filter((b) => b.enabled);
  const t = tone === 'dark'
    ? { text: 'text-white/90', muted: 'text-white/70', link: 'text-sun hover:text-white', card: 'bg-black/40 backdrop-blur', rule: 'border-white/20' }
    : { text: 'text-cocoa', muted: 'text-ink-300', link: 'text-brand-700 hover:text-cocoa', card: 'bg-ink-900', rule: 'border-ink-600' };

  if (shown.length === 0) return legacyContext ? <p className={`mt-3 text-sm leading-relaxed ${t.text}`}>{legacyContext}</p> : null;

  return (
    <div className="mt-3 flex flex-col gap-2.5">
      {shown.map((b) => {
        switch (b.type) {
          case 'context':
            return <p key={b.id} className={`text-sm leading-relaxed ${t.text}`}>{b.text}</p>;
          case 'read_more':
            return <ReadMore key={b.id} title={b.title} text={b.text} tone={t} />;
          case 'image':
            return (
              <figure key={b.id} className="overflow-hidden rounded-2xl">
                <img src={b.url} alt={b.alt ?? ''} loading="lazy" decoding="async" className="max-h-56 w-full object-cover" />
                {b.caption && <figcaption className={`px-1 pt-1.5 text-xs ${t.muted}`}>{b.caption}</figcaption>}
              </figure>
            );
          case 'gallery':
            return (
              <div key={b.id} className="no-scrollbar -mx-1 flex snap-x gap-2 overflow-x-auto px-1" role="list" aria-label="Photos">
                {b.images.map((img, i) => (
                  <img
                    key={i}
                    role="listitem"
                    src={img.url}
                    alt={img.alt ?? ''}
                    loading="lazy"
                    decoding="async"
                    className="h-32 w-44 shrink-0 snap-start rounded-xl object-cover"
                  />
                ))}
              </div>
            );
          case 'sources':
            return (
              <div key={b.id} className={`text-xs ${t.muted}`}>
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
              <p key={b.id} className={`flex gap-1.5 text-xs leading-relaxed ${t.muted}`}>
                <Icon size={13} className={`mt-0.5 shrink-0 ${b.tone === 'warning' ? 'text-sun' : ''}`} aria-hidden />
                <span>{b.text}</span>
              </p>
            );
          }
          default:
            return null;
        }
      })}
    </div>
  );
}

function ReadMore({ title, text, tone }: { title: string; text: string; tone: { text: string; card: string; rule: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-2xl ${tone.card}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`flex min-h-11 w-full items-center justify-between gap-2 px-3.5 text-left text-sm font-semibold ${tone.text}`}
      >
        {title}
        <ChevronDown size={17} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && <p className={`animate-reveal whitespace-pre-line border-t px-3.5 pb-3 pt-2.5 text-sm leading-relaxed ${tone.rule} ${tone.text}`}>{text}</p>}
    </div>
  );
}
