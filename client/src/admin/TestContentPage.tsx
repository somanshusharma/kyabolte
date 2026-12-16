import { ArrowDown, ArrowUp, ArrowUpToLine, ExternalLink, FlaskConical, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { deletePoll } from '../lib/admin';
import { clearTestActivity, deletePrediction, deleteTestContent, fetchTestContent, setFeedOrder, setTestVisible, type TestContent } from '../lib/adminPlay';
import { formatLabel } from '../lib/predictFormats';
import { formatCount, friendlyError } from '../lib/util';
import { EmptyState, ErrorNote, Header, Loading, Panel, Pill, Retry, Toggle, danger, small, useLoad } from './ui';

const pollFormats = { choice: 'Multiple choice', yes_no: 'YES / NO', image_choice: 'Picture options' } as const;

type Row = { id: string; slug: string; question: string; status: string; kind: 'poll' | 'prediction'; format: string; uses: string[]; activity: number };

/**
 * Everything marked as test content, in one place. Nothing here can touch
 * real content: the database applies each action only to items with the
 * test mark.
 */
export function TestContentPage() {
  const { data, error, reload, setData } = useLoad<TestContent>(fetchTestContent);
  const [kind, setKind] = useState<'poll' | 'prediction'>('poll');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState<'clear' | 'delete' | string | null>(null);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setActionError('');
    setNote('');
    try {
      const said = await fn();
      if (said) setNote(said);
      setConfirm(null);
    } catch (err) {
      setActionError(friendlyError(err));
      reload();
    } finally {
      setBusy(false);
    }
  };

  if (error) return <Retry error={error} onRetry={reload} />;
  if (!data) return <Loading what="test content" />;

  const rows: Row[] =
    kind === 'poll'
      ? data.polls.map((p) => ({ ...p, kind, format: pollFormats[p.format] ?? p.format, activity: p.votes }))
      : data.predictions.map((p) => ({ ...p, kind, format: formatLabel(p.format), uses: [], activity: p.entries }));

  /** Moves one item and saves the whole order. The list changes at once and is loaded again if saving fails. */
  const move = (from: number, to: number) => {
    const list: { id: string }[] = [...(kind === 'poll' ? data.polls : data.predictions)];
    const [x] = list.splice(from, 1);
    list.splice(to, 0, x);
    setData({ ...data, [kind === 'poll' ? 'polls' : 'predictions']: list } as TestContent);
    void run(() => setFeedOrder(kind, list.map((i) => i.id)).then(() => {}));
  };

  const total = data.polls.length + data.predictions.length + data.challenges;
  const word = kind === 'poll' ? 'vote' : 'prediction';

  return (
    <div className="space-y-4">
      <Header title="Test content" subtitle="Items made for testing. They carry a Test label on the site and stay apart from real content." />

      <Panel>
        <Toggle
          checked={data.visible}
          onChange={(visible) => void run(() => setTestVisible(visible).then(() => setData({ ...data, visible })))}
          title="Show test content on the site"
          hint={data.visible ? 'Visitors can see and answer test items. Turn this off before launch.' : 'Hidden from everyone, including direct links. Nothing is deleted.'}
        />
        <div className="mt-4 flex flex-wrap gap-2 border-t border-stone-200 pt-4">
          <button type="button" disabled={busy || total === 0} onClick={() => setConfirm(confirm === 'clear' ? null : 'clear')} className={small}>
            <RotateCcw size={15} /> Clear test votes and activity
          </button>
          <button type="button" disabled={busy || total === 0} onClick={() => setConfirm(confirm === 'delete' ? null : 'delete')} className={`${small} text-red-700`}>
            <Trash2 size={15} /> Delete all test content
          </button>
        </div>
        {(confirm === 'clear' || confirm === 'delete') && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
            <p className="text-sm font-semibold text-red-800">
              {confirm === 'clear'
                ? 'Delete every vote, prediction, like, save, share, view and reason on test items? The items stay, as if new. This cannot be undone.'
                : `Delete all ${formatCount(data.polls.length)} test polls and ${formatCount(data.predictions.length)} test predictions${data.challenges ? ` and ${data.challenges} test ${data.challenges === 1 ? 'challenge' : 'challenges'}` : ''}, with everything people did on them? Real content is not touched. This cannot be undone.`}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                className={`${danger} min-h-11 text-sm`}
                onClick={() =>
                  void run(async () => {
                    if (confirm === 'clear') {
                      const r = await clearTestActivity();
                      reload();
                      return `Cleared ${formatCount(r.votes)} test votes and ${formatCount(r.entries)} test predictions.`;
                    }
                    const r = await deleteTestContent();
                    reload();
                    return `Deleted ${formatCount(r.polls)} test polls and ${formatCount(r.predictions)} test predictions.`;
                  })
                }
              >
                {busy ? 'Working…' : confirm === 'clear' ? 'Yes, clear activity' : 'Yes, delete all'}
              </button>
              <button type="button" onClick={() => setConfirm(null)} className={small}>Keep it</button>
            </div>
          </div>
        )}
        {note && <p role="status" className="mt-3 text-sm font-medium text-emerald-700">{note}</p>}
        {actionError && <div className="mt-3"><ErrorNote>{actionError}</ErrorNote></div>}
      </Panel>

      <div className="flex gap-2" role="tablist" aria-label="Kind of content">
        {(['poll', 'prediction'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${kind === k ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700'}`}>
            {k === 'poll' ? `Polls (${data.polls.length})` : `Predictions (${data.predictions.length})`}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<FlaskConical size={20} />} title={`No test ${kind === 'poll' ? 'polls' : 'predictions'}`}>Turn on “Test content” when you create one, and it appears here.</EmptyState>
      ) : (
        <>
          <p className="text-sm text-stone-500">This is their order in the feed, after any featured poll. A prediction follows every four polls.</p>
          <ol className="space-y-2">
            {rows.map((r, i) => (
              <li key={r.id} className="rounded-2xl border border-stone-200 bg-white p-3">
                <div className="flex items-start gap-3">
                  <span className="w-7 shrink-0 pt-0.5 text-right text-sm font-bold tabular-nums text-stone-500">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold leading-snug text-cocoa">{r.question}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                      <Pill tone="amber">Test</Pill>
                      <Pill>{r.format}</Pill>
                      {r.uses.map((u) => <Pill key={u} tone="teal">{u}</Pill>)}
                      {r.status !== 'published' && r.status !== 'open' && <Pill tone="red">{r.status}</Pill>}
                      <span>{formatCount(r.activity)} {r.activity === 1 ? word : `${word}s`}</span>
                    </p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 pl-10">
                  <button type="button" aria-label="Move to the top" disabled={busy || i === 0} onClick={() => move(i, 0)} className={`${small} px-2.5`}><ArrowUpToLine size={15} /></button>
                  <button type="button" aria-label="Move up" disabled={busy || i === 0} onClick={() => move(i, i - 1)} className={`${small} px-2.5`}><ArrowUp size={15} /></button>
                  <button type="button" aria-label="Move down" disabled={busy || i === rows.length - 1} onClick={() => move(i, i + 1)} className={`${small} px-2.5`}><ArrowDown size={15} /></button>
                  <Link to={r.kind === 'poll' ? `/admin/polls/${r.id}/edit` : `/admin/predictions?edit=${r.id}`} className={small}><Pencil size={15} /> Edit</Link>
                  <a href={r.kind === 'poll' ? `/p/${r.slug}` : `/predict/${r.slug}`} target="_blank" rel="noopener noreferrer" className={small}><ExternalLink size={15} /> View</a>
                  {confirm === r.id ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void run(() => (r.kind === 'poll' ? deletePoll(r.id) : deletePrediction(r.id)).then(reload))} className={`${small} border-red-600 bg-red-600 text-white hover:bg-red-700`}>Delete for good</button>
                      <button type="button" onClick={() => setConfirm(null)} className={small}>Keep it</button>
                    </>
                  ) : (
                    <button type="button" aria-label="Delete" disabled={busy} onClick={() => setConfirm(r.id)} className={`${small} px-2.5 text-red-700`}><Trash2 size={15} /></button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
