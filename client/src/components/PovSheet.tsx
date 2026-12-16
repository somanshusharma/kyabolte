import { Lock, Sparkles, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchPovInsights, requestPovSummary, submitPov } from '../lib/play';
import { formatDateTime, friendlyError } from '../lib/util';
import type { Poll, PovInsights } from '../types';
import { Sheet } from './Sheet';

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
 * Opened from the second side of a slide: write your own reason, and read the
 * full AI summary when there is one. A reason stays private unless its writer
 * ticks the box to show it, and it never carries a name.
 */
export function PovSheet({ poll, onClose, onChanged }: { poll: Poll; onClose: () => void; onChanged: (poll: Poll) => void }) {
  const [insights, setInsights] = useState<PovInsights | null>(null);
  const [loadError, setLoadError] = useState('');
  const [text, setText] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const asked = useRef(false);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const myOption = poll.options.find((o) => o.id === poll.myVote);
  const mine = poll.reveal?.myPov;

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

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError('');
    const body = text.trim().replace(/\s+/g, ' ');
    try {
      setInsights(await submitPov(poll.id, body, isPublic));
      setText('');
      changed.current({
        ...poll,
        hasPov: true,
        povCount: poll.povCount + 1,
        reveal: poll.reveal && { ...poll.reveal, myPov: { text: body, isPublic } },
      });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSending(false);
    }
  }

  const s = insights?.summary;
  const length = text.trim().length;

  return (
    <Sheet title={poll.question} onClose={onClose}>
      <section className="mt-4 rounded-2xl border border-ink-600 bg-white p-4">
        {!poll.myVote ? (
          <p className="text-sm text-ink-300">Vote first, then you can tell us why you chose your answer.</p>
        ) : mine || insights?.myPov ? (
          <>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-300">
              {mine?.isPublic ? <Users size={12} /> : <Lock size={12} />}
              {mine?.isPublic ? 'Your reason · shown without your name' : 'Your reason · only you can see this'}
            </p>
            <p className="mt-2 text-sm leading-relaxed">{mine?.text ?? insights?.myPov}</p>
          </>
        ) : (
          <form onSubmit={send}>
            <label htmlFor="pov" className="font-display text-[17px] font-bold">
              What made you choose “{myOption?.label}”?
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
            <p className="mt-1 text-right text-xs tabular-nums text-ink-300">
              {length}/{MAX}
            </p>
            <label className="mt-1 flex cursor-pointer items-start gap-2.5 rounded-xl bg-ink-900 p-3 text-sm leading-snug">
              <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-500" />
              <span>
                <span className="font-semibold">Show my reason to other voters</span>
                <span className="block text-xs text-ink-300">Without your name. After voting closes, anyone can see it. If you leave this off, it stays private and only counts towards a summary of many reasons.</span>
              </span>
            </label>
            {error && (
              <p role="alert" className="mt-2 text-sm font-medium text-red-700">
                {error}
              </p>
            )}
            <button type="submit" disabled={sending || length < 10} className="mt-3 w-full rounded-full bg-brand-500 px-4 py-3 text-[15px] font-bold text-cocoa hover:bg-brand-600 disabled:opacity-50">
              {sending ? 'Sending…' : isPublic ? 'Share my reason' : 'Save my reason'}
            </button>
            <p className="mt-2 text-xs leading-relaxed text-ink-300">No links, phone numbers or email addresses. Optional: you can skip this.</p>
          </form>
        )}
      </section>

      {loadError && <p className="mt-3 text-sm text-red-700">{loadError}</p>}

      {insights?.canView && s && (
        <section className="mt-5">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold">
            <Sparkles size={18} className="text-brand-400" /> Why people chose
          </h3>
          <p className="mt-0.5 text-xs font-semibold text-teal-700">AI-generated summary of reasons voters wrote</p>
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
              {insights.generatedAt ? `, ${formatDateTime(insights.generatedAt)}` : ''}. It reflects only those people, not everyone, and may miss nuance. The results are the actual vote counts.
              {refreshing ? ' Updating with newer reasons…' : ''}
            </p>
          </div>
        </section>
      )}
    </Sheet>
  );
}
