import { Check, Download, Link2, MessageCircle, Send, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { trackShare } from '../lib/data';
import type { ShareSource } from '../types';
import { pollUrl } from '../brand';
import { canShareFiles, copyText, downloadBlob, renderShareCard, shareFile, shareHeadline, shareLine, shareText, whatsappUrl } from '../lib/share';
import type { Poll } from '../types';

export function ShareSheet({ poll, onClose }: { poll: Poll; onClose: () => void }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    renderShareCard(poll)
      .then((b) => alive && setBlob(b))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [poll]);

  const preview = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const file = blob ? shareFile(blob, poll) : null;
  const nativeShare = !!file && canShareFiles(file);
  const url = pollUrl(poll.slug, true);
  const log = (source: ShareSource) => trackShare(poll.id, source);

  async function shareNative() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: `${shareText(poll)}\n${url}` });
      // Counted only once the share sheet reports success, not when it was merely opened.
      log('native');
    } catch {
      /* the person closed the share sheet */
    }
  }

  async function copy() {
    if (await copyText(url)) {
      log('copy');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  const action = 'flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-[15px] font-semibold transition-colors disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-cocoa/60 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-ink-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-cocoa">{shareHeadline(poll)}</h2>
            <p className="mt-0.5 text-sm text-ink-300">{shareLine(poll)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-ink-300 hover:bg-ink-700 hover:text-cocoa">
            <X size={20} />
          </button>
        </div>

        <div className="mx-auto mt-4 aspect-[9/16] h-[40dvh] max-h-[420px] overflow-hidden rounded-2xl border border-ink-600 bg-ink-900">
          {preview ? (
            <img src={preview} alt="Your share card" className="h-full w-full object-cover" />
          ) : (
            <div className="grid h-full place-items-center px-4 text-center text-sm text-ink-300">
              {failed ? 'The image could not be created, but you can still share the link.' : 'Creating your card…'}
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {nativeShare && (
            <button type="button" onClick={shareNative} className={`${action} col-span-2 bg-brand-500 text-cocoa hover:bg-brand-600`}>
              <Send size={18} /> Share to Instagram, WhatsApp and more
            </button>
          )}
          <a
            href={whatsappUrl(poll)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => log('whatsapp')}
            className={`${action} ${nativeShare ? 'bg-ink-700 text-cocoa hover:bg-ink-600' : 'col-span-2 bg-teal-700 text-[#fff] hover:bg-teal-800'}`}
          >
            <MessageCircle size={18} /> WhatsApp
          </a>
          <button
            type="button"
            disabled={!blob}
            onClick={() => {
              if (!blob || !file) return;
              log('download');
              downloadBlob(blob, file.name);
            }}
            className={`${action} bg-ink-700 text-cocoa hover:bg-ink-600`}
          >
            <Download size={18} /> Save image
          </button>
          <button type="button" onClick={copy} className={`${action} bg-ink-700 text-cocoa hover:bg-ink-600 ${nativeShare ? 'col-span-2' : ''}`}>
            {copied ? <Check size={18} className="text-teal-700" /> : <Link2 size={18} />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        {!nativeShare && (
          <p className="mt-3 text-center text-xs text-ink-300">For Instagram Stories, save the image and add it to your story.</p>
        )}
      </div>
    </div>
  );
}
