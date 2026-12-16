import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { uploadPollImage } from '../lib/admin';
import { friendlyError } from '../lib/util';
import type { RevealBlock } from '../types';
import { ErrorNote, input, label, small } from './ui';

/**
 * Edits the optional blocks of one side of a slide: add, remove, reorder,
 * switch off. The server checks every block again when it is saved.
 */

type BlockType = RevealBlock['type'];
interface TypeInfo {
  type: BlockType;
  label: string;
  hint: string;
}

const FRONT: TypeInfo[] = [
  { type: 'context', label: 'Context', hint: 'One or two neutral sentences.' },
  { type: 'read_more', label: 'Read more', hint: 'Longer background that opens in a panel.' },
  { type: 'image', label: 'Image', hint: 'One extra picture with a caption.' },
  { type: 'gallery', label: 'Gallery', hint: '2 to 6 pictures that scroll sideways.' },
  { type: 'sources', label: 'Sources', hint: 'Links to where the facts come from.' },
  { type: 'note', label: 'Note', hint: 'A short notice, such as a disclaimer.' },
];
/** The second side offers these first, then everything the question side has. */
const BACK: TypeInfo[] = [
  { type: 'explanation', label: 'Explanation', hint: 'Why it is like this. Long text opens in a panel.' },
  { type: 'why_matters', label: 'Why this matters', hint: 'What the question means for people.' },
  { type: 'perspectives', label: 'Ways to look at it', hint: '2 to 4 views, written by you and labelled so.' },
  { type: 'community', label: 'Community reasons', hint: 'Reasons voters chose to show, and the box to add one.' },
  { type: 'ai_insight', label: 'AI insight', hint: 'Appears only once enough voters gave reasons.' },
  { type: 'related', label: 'Related information', hint: '1 to 5 facts or links.' },
  ...FRONT,
];
const nameOf = (t: BlockType) => BACK.find((x) => x.type === t)?.label ?? t;
/** Filled in by voters, so there is nothing to write and only one makes sense. */
const automatic = (t: BlockType) => t === 'community' || t === 'ai_insight';
export const MAX_BLOCKS = 12;

const newId = () => `b${Math.random().toString(36).slice(2, 9)}`;

function blank(type: BlockType): RevealBlock {
  const base = { id: newId(), enabled: true };
  switch (type) {
    case 'context':
      return { ...base, type, text: '' };
    case 'read_more':
      return { ...base, type, title: 'Read more', text: '' };
    case 'image':
      return { ...base, type, url: '', alt: '', caption: '' };
    case 'gallery':
      return { ...base, type, images: [] };
    case 'sources':
      return { ...base, type, items: [{ label: '', url: '' }] };
    case 'note':
      return { ...base, type, text: '', tone: 'info' };
    case 'explanation':
      return { ...base, type, title: '', text: '' };
    case 'why_matters':
      return { ...base, type, text: '' };
    case 'perspectives':
      return { ...base, type, title: '', items: [{ label: '', text: '' }, { label: '', text: '' }] };
    case 'related':
      return { ...base, type, title: '', items: [{ label: '', text: '', url: '' }] };
    case 'community':
    case 'ai_insight':
      return { ...base, type };
  }
}

/** Plain-language problems the server would refuse, shown before saving. */
export function blockProblems(blocks: RevealBlock[], side = ''): string[] {
  const out: string[] = [];
  const https = (u: string) => /^https:\/\//.test(u);
  /** Pictures may also be a file on this site. */
  const picture = (u: string) => https(u) || /^\/[A-Za-z0-9]/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(u);
  blocks.forEach((b, i) => {
    const n = `${side}Block ${i + 1} (${nameOf(b.type)})`;
    if (b.type === 'context' && !b.text.trim()) out.push(`${n}: write the text.`);
    if (b.type === 'read_more' && !b.text.trim()) out.push(`${n}: write the text.`);
    if (b.type === 'image' && !picture(b.url)) out.push(`${n}: add a picture.`);
    if (b.type === 'gallery' && (b.images.length < 2 || b.images.length > 6)) out.push(`${n}: add 2 to 6 pictures.`);
    if (b.type === 'sources' && (b.items.length === 0 || b.items.some((s) => !s.label.trim() || !https(s.url))))
      out.push(`${n}: every source needs a name and a link starting with https://.`);
    if ((b.type === 'note' || b.type === 'explanation' || b.type === 'why_matters') && !b.text.trim()) out.push(`${n}: write the text.`);
    if (b.type === 'perspectives' && (b.items.length < 2 || b.items.some((x) => !x.label.trim() || !x.text.trim()))) out.push(`${n}: write at least two views, each with a name and text.`);
    if (b.type === 'related' && b.items.some((x) => !x.label.trim() || (x.url && !https(x.url)))) out.push(`${n}: every item needs a title, and links must start with https://.`);
  });
  return out;
}

function ImagePick({ onPicked, children }: { onPicked: (url: string) => void; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <label className={`${small} cursor-pointer ${busy ? 'opacity-60' : ''}`}>
        <ImagePlus size={15} /> {busy ? 'Uploading…' : children}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={busy}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            setError('');
            try {
              onPicked(await uploadPollImage(f));
            } catch (err) {
              setError(friendlyError(err));
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <ErrorNote>{error}</ErrorNote>
    </>
  );
}

function Fields({ b, set }: { b: RevealBlock; set: (b: RevealBlock) => void }) {
  switch (b.type) {
    case 'explanation':
      return (
        <div className="space-y-2">
          <input maxLength={60} className={input} value={b.title ?? ''} onChange={(e) => set({ ...b, title: e.target.value })} placeholder="Heading (optional), e.g. Why prices rise in summer" aria-label="Heading" />
          <textarea rows={5} maxLength={1500} className={input} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} placeholder="Explain it plainly. Keep opinions out, or say whose they are." aria-label="Explanation" />
          <p className="text-xs text-stone-500">{b.text.length}/1500</p>
        </div>
      );
    case 'why_matters':
      return <textarea rows={3} maxLength={600} className={input} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} placeholder="What does the answer change for people?" aria-label="Why this question matters" />;
    case 'perspectives':
      return (
        <div className="space-y-2">
          <input maxLength={60} className={input} value={b.title ?? ''} onChange={(e) => set({ ...b, title: e.target.value })} placeholder="Heading (optional)" aria-label="Heading" />
          {b.items.map((x, i) => (
            <div key={i} className="flex gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <input maxLength={80} className={input} value={x.label} onChange={(e) => set({ ...b, items: b.items.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) })} placeholder="e.g. A daily commuter" aria-label={`View ${i + 1} name`} />
                <textarea rows={2} maxLength={300} className={input} value={x.text} onChange={(e) => set({ ...b, items: b.items.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) })} placeholder="How they might see it" aria-label={`View ${i + 1} text`} />
              </div>
              {b.items.length > 2 && (
                <button type="button" aria-label={`Remove view ${i + 1}`} onClick={() => set({ ...b, items: b.items.filter((_, j) => j !== i) })} className={small}>
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
          {b.items.length < 4 && (
            <button type="button" onClick={() => set({ ...b, items: [...b.items, { label: '', text: '' }] })} className={small}>
              <Plus size={15} /> Add view
            </button>
          )}
          <p className="text-xs text-stone-500">Shown as written by the KyaBolte team. Never write these as if voters had said them.</p>
        </div>
      );
    case 'related':
      return (
        <div className="space-y-2">
          <input maxLength={60} className={input} value={b.title ?? ''} onChange={(e) => set({ ...b, title: e.target.value })} placeholder="Heading (optional)" aria-label="Heading" />
          {b.items.map((x, i) => (
            <div key={i} className="flex gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <input maxLength={80} className={input} value={x.label} onChange={(e) => set({ ...b, items: b.items.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) })} placeholder="Title" aria-label={`Item ${i + 1} title`} />
                <input maxLength={200} className={input} value={x.text ?? ''} onChange={(e) => set({ ...b, items: b.items.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) })} placeholder="One line (optional)" aria-label={`Item ${i + 1} text`} />
                <input type="url" className={input} value={x.url ?? ''} onChange={(e) => set({ ...b, items: b.items.map((y, j) => (j === i ? { ...y, url: e.target.value.trim() } : y)) })} placeholder="https:// (optional)" aria-label={`Item ${i + 1} link`} />
              </div>
              {b.items.length > 1 && (
                <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => set({ ...b, items: b.items.filter((_, j) => j !== i) })} className={small}>
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
          {b.items.length < 5 && (
            <button type="button" onClick={() => set({ ...b, items: [...b.items, { label: '', text: '', url: '' }] })} className={small}>
              <Plus size={15} /> Add item
            </button>
          )}
        </div>
      );
    case 'community':
      return <p className="text-sm text-stone-600">Filled in by voters: reasons they chose to show, without names, and a box to add one. You can hide any reason under POV Insights.</p>;
    case 'ai_insight':
      return <p className="text-sm text-stone-600">Filled in by itself once enough voters have written reasons. Until then nothing is shown.</p>;
    case 'context':
      return (
        <textarea rows={2} maxLength={400} className={input} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} placeholder="One or two neutral sentences of background." aria-label="Context text" />
      );
    case 'read_more':
      return (
        <div className="space-y-2">
          <input maxLength={60} className={input} value={b.title} onChange={(e) => set({ ...b, title: e.target.value })} placeholder="Read more" aria-label="Button title" />
          <textarea rows={4} maxLength={2000} className={input} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} placeholder="Background people can open if they want it." aria-label="Read more text" />
          <p className="text-xs text-stone-500">{b.text.length}/2000</p>
        </div>
      );
    case 'image':
      return (
        <div className="space-y-2">
          {b.url ? <img src={b.url} alt="" className="max-h-40 rounded-xl object-cover" /> : null}
          <ImagePick onPicked={(url) => set({ ...b, url })}>{b.url ? 'Replace picture' : 'Upload picture'}</ImagePick>
          <input maxLength={200} className={input} value={b.alt ?? ''} onChange={(e) => set({ ...b, alt: e.target.value })} placeholder="Describe the picture for people who cannot see it" aria-label="Alt text" />
          <input maxLength={200} className={input} value={b.caption ?? ''} onChange={(e) => set({ ...b, caption: e.target.value })} placeholder="Caption or credit (optional)" aria-label="Caption" />
        </div>
      );
    case 'gallery':
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {b.images.map((img, i) => (
              <div key={i} className="relative">
                <img src={img.url} alt="" className="h-20 w-24 rounded-lg object-cover" />
                <button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => set({ ...b, images: b.images.filter((_, j) => j !== i) })} className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full bg-white shadow">
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
          {b.images.length < 6 && <ImagePick onPicked={(url) => set({ ...b, images: [...b.images, { url, alt: '' }] })}>Add picture</ImagePick>}
          <p className="text-xs text-stone-500">2 to 6 pictures. Use only pictures you own or have permission to use.</p>
        </div>
      );
    case 'sources':
      return (
        <div className="space-y-2">
          {b.items.map((s, i) => (
            <div key={i} className="flex gap-2">
              <input maxLength={80} className={input} value={s.label} onChange={(e) => set({ ...b, items: b.items.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} placeholder="Name, e.g. Census 2011" aria-label={`Source ${i + 1} name`} />
              <input type="url" className={input} value={s.url} onChange={(e) => set({ ...b, items: b.items.map((x, j) => (j === i ? { ...x, url: e.target.value.trim() } : x)) })} placeholder="https://" aria-label={`Source ${i + 1} link`} />
              {b.items.length > 1 && (
                <button type="button" aria-label={`Remove source ${i + 1}`} onClick={() => set({ ...b, items: b.items.filter((_, j) => j !== i) })} className={small}>
                  <X size={15} />
                </button>
              )}
            </div>
          ))}
          {b.items.length < 5 && (
            <button type="button" onClick={() => set({ ...b, items: [...b.items, { label: '', url: '' }] })} className={small}>
              <Plus size={15} /> Add source
            </button>
          )}
        </div>
      );
    case 'note':
      return (
        <div className="space-y-2">
          <textarea rows={2} maxLength={300} className={input} value={b.text} onChange={(e) => set({ ...b, text: e.target.value })} placeholder="e.g. Figures are estimates from the 2023 report." aria-label="Note text" />
          <select className={input} value={b.tone} onChange={(e) => set({ ...b, tone: e.target.value as 'info' | 'warning' })} aria-label="Note style">
            <option value="info">Information</option>
            <option value="warning">Warning</option>
          </select>
        </div>
      );
  }
}

/** `side` decides which blocks can be added: the question side has no results to explain. */
export function BlockEditor<B extends RevealBlock>({ blocks, onChange: change, side = 'front' }: { blocks: B[]; onChange: (b: B[]) => void; side?: 'front' | 'back' }) {
  const [adding, setAdding] = useState(false);
  // Only the types offered for this side can be added, so the list keeps its type.
  const onChange = (next: RevealBlock[]) => change(next as B[]);
  const types = (side === 'front' ? FRONT : BACK).filter((t) => !automatic(t.type) || !blocks.some((b) => b.type === t.type));
  const move = (i: number, to: number) => {
    if (to < 0 || to >= blocks.length) return;
    const next: RevealBlock[] = [...blocks];
    const [x] = next.splice(i, 1);
    next.splice(to, 0, x);
    onChange(next);
  };
  const set = (i: number, b: RevealBlock) => onChange(blocks.map((x, j) => (j === i ? b : x)));

  return (
    <div>
      <p className={label}>{side === 'front' ? 'Content blocks (optional)' : 'After-vote side'}</p>
      <p className="-mt-1 mb-2 text-sm text-stone-500">
        {side === 'front'
          ? 'Shown under the question, in this order. Switch a block off to hide it without deleting it.'
          : 'The slide turns over after someone votes. It starts with the result, then these blocks in this order. Anything empty is left out.'}
      </p>
      {blocks.length > 0 && (
        <ol className="space-y-3">
          {blocks.map((b, i) => (
            <li key={b.id} className={`rounded-2xl border p-3 ${b.enabled ? 'border-stone-200 bg-white' : 'border-dashed border-stone-300 bg-stone-50'}`}>
              <div className="mb-2 flex items-center gap-1.5">
                <span className="flex-1 text-sm font-bold text-stone-700">
                  {i + 1}. {nameOf(b.type)}
                  {!b.enabled && <span className="ml-2 text-xs font-semibold text-stone-500">Hidden</span>}
                </span>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)} className={`${small} px-2`}>
                  <ArrowUp size={15} />
                </button>
                <button type="button" aria-label="Move down" disabled={i === blocks.length - 1} onClick={() => move(i, i + 1)} className={`${small} px-2`}>
                  <ArrowDown size={15} />
                </button>
                <button type="button" aria-label={b.enabled ? 'Hide block' : 'Show block'} aria-pressed={!b.enabled} onClick={() => set(i, { ...b, enabled: !b.enabled })} className={`${small} px-2`}>
                  {b.enabled ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <button type="button" aria-label="Delete block" onClick={() => onChange(blocks.filter((_, j) => j !== i))} className={`${small} px-2 text-red-700`}>
                  <Trash2 size={15} />
                </button>
              </div>
              <Fields b={b} set={(nb) => set(i, nb)} />
            </li>
          ))}
        </ol>
      )}
      {blocks.length < MAX_BLOCKS &&
        (adding ? (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {types.map((t) => (
              <button
                key={t.type}
                type="button"
                onClick={() => {
                  onChange([...blocks, blank(t.type)]);
                  setAdding(false);
                }}
                className="rounded-xl border border-stone-200 bg-white p-3 text-left hover:border-brand-500"
              >
                <span className="block text-sm font-bold">{t.label}</span>
                <span className="block text-xs text-stone-500">{t.hint}</span>
              </button>
            ))}
            <button type="button" onClick={() => setAdding(false)} className={small}>
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className={`${small} mt-3`}>
            <Plus size={15} /> Add block
          </button>
        ))}
    </div>
  );
}
