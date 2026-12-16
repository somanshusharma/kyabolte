import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A panel over the page: from the bottom on phones, centred on wide screens.
 * It is drawn outside the feed, so reading something long never adds a second
 * scroll area to a slide or changes its height.
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-cocoa/70 sm:items-center" onClick={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="animate-rise max-h-[88dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl bg-ink-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-cocoa focus:outline-none sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-xl font-bold leading-snug">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-300 hover:bg-ink-700 hover:text-cocoa">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** True while any sheet or dialog is open: the feed ignores arrow keys then. */
export const dialogOpen = () => !!document.querySelector('[aria-modal="true"]');
