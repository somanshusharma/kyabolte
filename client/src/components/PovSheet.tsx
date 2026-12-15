import { Lock, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchPovInsights, requestPovSummary, submitPov } from '../lib/play';
import { formatDateTime, friendlyError } from '../lib/util';
import type { Poll, PovInsights } from '../types';

const MAX = 500;

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-4">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-300">{title}</h4>
      <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-cocoa">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * "Why did you choose X?" A private reason box, and the AI summary of everyone's
 * reasons. Single reasons are never shown to anyone else.
 */
export function PovSheet({ poll, onClose, onSubmitted }: { poll: Poll; onClose: () => void; onSubmitted: (pollId: string) => void }) {
  const [insights, setInsights] = useState<PovInsights | null>(null);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const asked = useRef(false);

  const myOption = poll.options.find((o) => o.id === poll.myVote);

  useEffect(() => {
    let alive = true;
    fetchPovInsights(poll.id)
      .then((r) => alive && setInsights(r))
      .catch((err) => alive && setLoadError(friendlyError(err)));
    return () => {
      alive = false;
    };
  }, [poll.id]);

  // Ask the server to write or refresh the summary when it says one is due.
  useEffect(() => {
    if (!insights?.needsRefresh || !insights.canView || asked.current) return;
    asked.current = true;
    setRefreshing(true);
    requestPovSummary(poll.id)
      .then((updated) => (updated ? fetchPovInsights(poll.id).then(setInsights) : undefined))
      .catch(() => {})
      .finally(() => setRefreshing(false));
  }, [insights, poll.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError('');
    try {
      const r = await submitPov(poll.id, text.trim());
      setInsights(r);
      setText('');
      onSubmitted(poll.id);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSending(false);
    }
  }

  const s = insights?.summary;
  const length = text.trim().length;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-cocoa/60 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Why people chose"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-ink-800 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-cocoa sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-xl font-bold leading-snug">{poll.question}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 text-ink-300 hover:bg-ink-700 hover:text-cocoa">
            <X size={20} />
          </button>
        </div>

        {/* Your reason */}
        <section className="mt-4 rounded-2xl border border-ink-600 bg-white p-4">
          {!poll.myVote ? (
            <p className="text-sm text-ink-300">Vote first, then you can tell us why you chose your answer.</p>
          ) : insights?.myPov ? (
            <>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-300">
                <Lock size={12} /> Your reason · only you can see this
              </p>
              <p className="mt-2 text-sm leading-relaxed">{insights.myPov}</p>
            </>
          ) : (
            <form onSubmit={send}>
              <label htmlFor="pov" className="font-display text-[17px] font-bold">
                Why did you choose “{myOption?.label}”?
              </label>
              <textarea
                id="pov"
                value={text}
                maxLength={MAX}
                rows={4}
                onChange={(e) => setText(e.target.value)}
                placeholder="In a sentence or two…"
                className="mt-2 w-full resize-none rounded-xl border border-ink-600 bg-ink-900/40 px-3 py-2.5 text-[16px] focus:border-brand-400 focus:outline-none"
              />
              <div className="mt-1 flex items-center justify-between text-xs text-ink-300">
                <span className="flex items-center gap-1">
                  <Lock size={12} /> Private. Only a summary of many reasons is ever shown.
                </span>
                <span className="tabular-nums">
                  {length}/{MAX}
                </span>
              </div>
              {error && (
                <p role="alert" className="mt-2 text-sm font-medium text-red-700">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={sending || length < 10}
                className="mt-3 w-full rounded-full bg-brand-500 px-4 py-3 text-[15px] font-bold text-cocoa hover:bg-brand-600 disabled:opacity-50"
              >
                {sending ? 'Sending…' : 'Share my reason'}
              </button>
              <p className="mt-2 text-xs leading-relaxed text-ink-300">No links, phone numbers or email addresses. Optional: you can skip this.</p>
            </form>
          )}
        </section>

        {/* AI summary */}
        <section className="mt-5">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <Sparkles size={18} className="text-brand-400" /> Why people chose
          </h3>
          <p className="mt-0.5 text-xs font-semibold text-teal-700">AI-generated summary of reasons voters wrote</p>

          {loadError && <p className="mt-3 text-sm text-red-700">{loadError}</p>}
          {!insights && !loadError && <p className="mt-3 text-sm text-ink-300">Loading…</p>}

          {insights && !insights.canView && <p className="mt-3 text-sm text-ink-300">Vote to see why people chose each answer.</p>}

          {insights?.canView && !s && insights.povCount < insights.threshold && (
            <p className="mt-3 rounded-xl bg-ink-700/60 px-3 py-2.5 text-sm leading-relaxed">
              Not enough reasons yet for a fair summary: {insights.povCount} of {insights.threshold} needed. Check back as more people explain their vote.
            </p>
          )}
          {insights?.canView && !s && insights.povCount >= insights.threshold && (
            <p className="mt-3 text-sm text-ink-300">{refreshing ? 'Writing the summary…' : 'The summary is being prepared. Check back shortly.'}</p>
          )}

          {insights?.canView && s && (
            <div className="mt-3 rounded-2xl border border-ink-600 bg-white p-4">
              <p className="text-sm leading-relaxed">{s.overview}</p>
              {s.by_option
                .filter((o) => o.reasons.length > 0)
                .map((o) => (
                  <List key={o.option} title={`Voters who chose “${o.option}”`} items={o.reasons} />
                ))}
              <List title="Less common views" items={s.minority_views} />
              <List title="Where they disagree" items={s.disagreements} />
              <List title="Common ground" items={s.common_ground} />
              <p className="mt-4 border-t border-ink-600 pt-3 text-xs leading-relaxed text-ink-300">
                Written by AI from {insights.summaryPovCount ?? insights.povCount} reasons that voters chose to share
                {insights.generatedAt ? `, ${formatDateTime(insights.generatedAt)}` : ''}. It reflects only those people, not everyone, and may
                miss nuance. Results above are the actual vote counts.
                {refreshing ? ' Updating with newer reasons…' : ''}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
