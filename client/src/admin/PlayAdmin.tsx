import { Check, EyeOff, Eye, Megaphone, Plus, RefreshCw, Sparkles, Trash2, Trophy, Zap } from 'lucide-react';
import { useState } from 'react';
import { listPolls, listCategories } from '../lib/admin';
import {
  announceChallenge,
  broadcast,
  deleteChallenge,
  deletePrediction,
  listChallenges,
  listPovs,
  listPredictions,
  refreshPovSummary,
  resolvePrediction,
  saveChallenge,
  savePrediction,
  setChallengeStatus,
  setPovStatus,
  voidPrediction,
  type AdminChallenge,
  type AdminChallengeQuestion,
  type AdminPrediction,
} from '../lib/adminPlay';
import { formatCount, formatDateTime, friendlyError, fromLocalInput, toLocalInput } from '../lib/util';
import { EmptyState, ErrorNote, Header, Loading, Panel, Pill, Retry, Toggle, ghost, input, label, primary, small, useLoad } from './ui';

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError('');
    try {
      await fn();
      after?.();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}

// =============================================================== POV moderation

/** Private reasons for one poll: moderation and the AI summary. Text is shown to admins only. */
export function PovModeration() {
  const polls = useLoad(() => listPolls(), []);
  const [pollId, setPollId] = useState('');
  const data = useLoad(() => (pollId ? listPovs(pollId) : Promise.resolve(null)), [pollId]);
  const act = useAction();
  const [note, setNote] = useState('');

  return (
    <Panel title="Moderate reasons" hint="Reasons are private. Voters only ever see the AI summary, never a single reason. Hidden reasons are left out of the summary.">
      {polls.error && <Retry error={polls.error} onRetry={polls.reload} />}
      {polls.data && (
        <select value={pollId} onChange={(e) => setPollId(e.target.value)} className={input} aria-label="Poll">
          <option value="">Choose a poll…</option>
          {polls.data
            .filter((p) => p.totalVotes > 0)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.question}
              </option>
            ))}
        </select>
      )}
      {pollId && !data.data && !data.error && <Loading what="reasons" />}
      {data.error && <Retry error={data.error} onRetry={data.reload} />}
      {data.data && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl bg-stone-50 p-3 text-sm">
            <p className="font-semibold">AI summary</p>
            {data.data.summary?.generated_at ? (
              <p className="mt-1 text-stone-600">
                Made {formatDateTime(data.data.summary.generated_at)} from {data.data.summary.pov_count} reasons
                {data.data.summary.model ? ` with ${data.data.summary.model}` : ''}.
              </p>
            ) : (
              <p className="mt-1 text-stone-600">Not made yet.</p>
            )}
            {data.data.summary?.error && <p className="mt-1 text-red-700">Last attempt failed: {data.data.summary.error}</p>}
            {data.data.summary?.summary?.overview && <p className="mt-2 leading-relaxed">{data.data.summary.summary.overview}</p>}
            <button
              type="button"
              disabled={act.busy}
              onClick={() =>
                act.run(
                  async () => {
                    const r = await refreshPovSummary(pollId);
                    setNote(r.updated ? 'Summary updated.' : r.error ? `Not updated: ${r.error}` : 'Not updated: there are not enough visible reasons yet.');
                  },
                  data.reload,
                )
              }
              className={`${small} mt-3`}
            >
              <RefreshCw size={15} /> {act.busy ? 'Working…' : 'Make the summary again now'}
            </button>
            {note && <p className="mt-2 text-stone-600">{note}</p>}
          </div>
          <ErrorNote>{act.error}</ErrorNote>
          {data.data.povs.length === 0 ? (
            <p className="text-sm text-stone-500">No reasons written for this poll yet.</p>
          ) : (
            <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200">
              {data.data.povs.map((v) => (
                <li key={v.id} className={`flex items-start gap-3 p-3 text-sm ${v.status === 'hidden' ? 'bg-stone-50 text-stone-500' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-stone-500">
                      Chose <b>{v.option}</b> · {formatDateTime(v.createdAt)} {v.status === 'hidden' && <Pill tone="red">Hidden</Pill>}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words">{v.text}</p>
                  </div>
                  <button
                    type="button"
                    disabled={act.busy}
                    onClick={() => act.run(() => setPovStatus(v.id, v.status === 'hidden' ? 'visible' : 'hidden'), data.reload)}
                    className={small}
                  >
                    {v.status === 'hidden' ? <><Eye size={15} /> Show</> : <><EyeOff size={15} /> Hide</>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}

// =================================================================== predictions

type PredDraft = { id?: string; question: string; details: string; categoryId: string; closesAt: string; points: number; options: { id?: string; text: string }[]; hasEntries: boolean };
const blankPred = (): PredDraft => ({ question: '', details: '', categoryId: '', closesAt: '', points: 10, options: [{ text: '' }, { text: '' }], hasEntries: false });

function PredictionEditor({ draft, onDone }: { draft: PredDraft; onDone: () => void }) {
  const [d, setD] = useState(draft);
  const cats = useLoad(() => listCategories(), []);
  const act = useAction();
  const set = (p: Partial<PredDraft>) => setD({ ...d, ...p });

  const save = (status: 'draft' | 'open') =>
    act.run(
      () =>
        savePrediction({
          id: d.id,
          question: d.question.trim(),
          details: d.details.trim(),
          categoryId: d.categoryId || null,
          closesAt: fromLocalInput(d.closesAt) ?? '',
          points: d.points,
          status,
          options: d.options.map((o) => ({ id: o.id, text: o.text.trim() })),
        }),
      onDone,
    );

  return (
    <Panel title={d.id ? 'Edit prediction' : 'New prediction'} hint="Only use events whose outcome you can verify from a public source.">
      <div className="space-y-4">
        <div>
          <label className={label} htmlFor="pq">Question</label>
          <input id="pq" className={input} maxLength={200} value={d.question} disabled={d.hasEntries} onChange={(e) => set({ question: e.target.value })} placeholder="Will India win the 3rd Test?" />
        </div>
        <div>
          <label className={label} htmlFor="pd">Details (optional)</label>
          <textarea id="pd" rows={2} className={input} maxLength={600} value={d.details} onChange={(e) => set({ details: e.target.value })} placeholder="How the result will be decided and which source counts." />
        </div>
        <div>
          <p className={label}>Options</p>
          <div className="space-y-2">
            {d.options.map((o, i) => (
              <div key={i} className="flex gap-2">
                <input
                  className={input}
                  maxLength={80}
                  disabled={d.hasEntries}
                  value={o.text}
                  aria-label={`Option ${i + 1}`}
                  onChange={(e) => set({ options: d.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
                />
                {d.options.length > 2 && !d.hasEntries && (
                  <button type="button" aria-label="Remove option" onClick={() => set({ options: d.options.filter((_, j) => j !== i) })} className={ghost}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {d.options.length < 6 && !d.hasEntries && (
            <button type="button" onClick={() => set({ options: [...d.options, { text: '' }] })} className={`${small} mt-2`}>
              <Plus size={15} /> Add option
            </button>
          )}
          {d.hasEntries && <p className="mt-1 text-sm text-stone-500">People have predicted, so the question, options and points are locked.</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="pc">Predictions close</label>
            <input id="pc" type="datetime-local" className={input} value={d.closesAt} onChange={(e) => set({ closesAt: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="pp">Points for a correct call</label>
            <input id="pp" type="number" min={1} max={1000} className={input} disabled={d.hasEntries} value={d.points} onChange={(e) => set({ points: Number(e.target.value) || 10 })} />
          </div>
          <div>
            <label className={label} htmlFor="pcat">Category</label>
            <select id="pcat" className={input} value={d.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              <option value="">None</option>
              {cats.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="text-sm text-stone-500">Free to play. No entry fee, stake or cash prize: points have no money value.</p>
        <ErrorNote>{act.error}</ErrorNote>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onDone} className={ghost}>Cancel</button>
          <button type="button" disabled={act.busy} onClick={() => save('draft')} className={ghost}>Save draft</button>
          <button type="button" disabled={act.busy} onClick={() => save('open')} className={primary}>{act.busy ? 'Saving…' : 'Open for predictions'}</button>
        </div>
      </div>
    </Panel>
  );
}

function ResolveBox({ p, onDone }: { p: AdminPrediction; onDone: () => void }) {
  const [option, setOption] = useState('');
  const [note, setNote] = useState('');
  const [source, setSource] = useState('');
  const act = useAction();
  return (
    <div className="mt-3 space-y-3 rounded-xl bg-stone-50 p-3">
      <p className="text-sm font-semibold">Record the verified result</p>
      <select className={input} value={option} onChange={(e) => setOption(e.target.value)} aria-label="Winning option">
        <option value="">Which option happened?</option>
        {p.options.map((o) => (
          <option key={o.id} value={o.id}>{o.text}</option>
        ))}
      </select>
      <textarea rows={2} className={input} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} placeholder="What happened (shown to everyone)" aria-label="Resolution note" />
      <input type="url" className={input} value={source} onChange={(e) => setSource(e.target.value)} placeholder="https:// source (recommended)" aria-label="Source link" />
      <ErrorNote>{act.error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={act.busy || !option}
          onClick={() => window.confirm('Award points to everyone who chose this option and notify all entrants? This cannot be undone.') && act.run(() => resolvePrediction(p.id, option, note, source), onDone)}
          className={primary}
        >
          <Check size={17} /> Confirm result
        </button>
        <button
          type="button"
          disabled={act.busy}
          onClick={() => window.confirm('Cancel this prediction? Nobody gets points; entrants are told why.') && act.run(() => voidPrediction(p.id, note), onDone)}
          className={ghost}
        >
          Cancel prediction
        </button>
      </div>
    </div>
  );
}

export function PredictionManager() {
  const list = useLoad(() => listPredictions(), []);
  const [editing, setEditing] = useState<PredDraft | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);
  const act = useAction();
  const done = () => {
    setEditing(null);
    setResolving(null);
    list.reload();
  };

  if (editing) return <PredictionEditor draft={editing} onDone={done} />;

  return (
    <Panel
      title="Manage predictions"
      hint="Predictions lock at their closing time. Only you can record the result, after verifying it."
      action={<button type="button" onClick={() => setEditing(blankPred())} className={small}><Plus size={15} /> New prediction</button>}
    >
      {list.error && <Retry error={list.error} onRetry={list.reload} />}
      {!list.data && !list.error && <Loading what="predictions" />}
      <ErrorNote>{act.error}</ErrorNote>
      {list.data && list.data.length === 0 && <EmptyState icon={<Trophy size={20} />} title="No predictions yet">Create one for an upcoming event with a clear, checkable outcome.</EmptyState>}
      {list.data && list.data.length > 0 && (
        <ul className="divide-y divide-stone-200">
          {list.data.map((p) => {
            const tone = p.state === 'open' ? 'green' : p.state === 'locked' ? 'amber' : p.state === 'resolved' ? 'teal' : 'stone';
            const label = p.state === 'locked' ? 'Awaiting result' : p.state[0].toUpperCase() + p.state.slice(1);
            return (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{p.question}</p>
                    <p className="mt-0.5 text-sm text-stone-500">
                      <Pill tone={tone}>{label}</Pill> closes {formatDateTime(p.closesAt)} · {formatCount(p.entries)} entries · {p.points} pts
                    </p>
                    {p.entries > 0 && (
                      <p className="mt-1 text-xs text-stone-500">
                        {p.options.map((o) => `${o.text}: ${p.counts[o.id] ?? 0}${p.resolvedOptionId === o.id ? ' ✓' : ''}`).join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(p.status === 'draft' || p.status === 'open') && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({ id: p.id, question: p.question, details: p.details, categoryId: p.categoryId ?? '', closesAt: toLocalInput(p.closesAt), points: p.points, options: p.options, hasEntries: p.entries > 0 })
                        }
                        className={small}
                      >
                        Edit
                      </button>
                    )}
                    {p.state === 'locked' && (
                      <button type="button" onClick={() => setResolving(resolving === p.id ? null : p.id)} className={small}>
                        Record result
                      </button>
                    )}
                    {p.entries === 0 && (
                      <button type="button" disabled={act.busy} onClick={() => window.confirm('Delete this prediction?') && act.run(() => deletePrediction(p.id), list.reload)} className={small}>
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
                {resolving === p.id && <ResolveBox p={p} onDone={done} />}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// ==================================================================== challenges

const blankQ = (): AdminChallengeQuestion => ({ question: '', explanation: '', options: ['', ''], correct: 0 });
function blankChallenge(): AdminChallenge {
  const open = new Date();
  open.setHours(open.getHours() + 1, 0, 0, 0);
  const close = new Date(open.getTime() + 7 * 864e5);
  return {
    id: '', title: '', intro: '', opensAt: open.toISOString(), closesAt: close.toISOString(), status: 'draft', state: 'draft',
    eligibility: 'Anyone with a KyaBolte account. One entry per account.',
    scoringRules: 'One point per correct answer. Highest score wins; equal scores are ranked by earlier submission.',
    winnerMethod: '', prizeTitle: '', prizeDetails: '', prizeTerms: '', prizeConfirmed: false, participants: 0, questions: [],
  };
}

function ChallengeEditor({ initial, onDone }: { initial: AdminChallenge; onDone: () => void }) {
  const [c, setC] = useState(initial);
  const [opens, setOpens] = useState(toLocalInput(initial.opensAt));
  const [closes, setCloses] = useState(toLocalInput(initial.closesAt));
  const act = useAction();
  const locked = initial.participants > 0;
  const set = (p: Partial<AdminChallenge>) => setC({ ...c, ...p });
  const setQ = (i: number, p: Partial<AdminChallengeQuestion>) => set({ questions: c.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) });

  const save = () =>
    act.run(async () => {
      await saveChallenge({ ...c, id: c.id || undefined, opensAt: fromLocalInput(opens) ?? '', closesAt: fromLocalInput(closes) ?? '' });
    }, onDone);

  const field = (key: keyof AdminChallenge, text: string, rows = 2, max = 800, placeholder = '') => (
    <div>
      <label className={label} htmlFor={`c-${key}`}>{text}</label>
      <textarea id={`c-${key}`} rows={rows} maxLength={max} className={input} value={String(c[key] ?? '')} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value } as Partial<AdminChallenge>)} />
    </div>
  );

  return (
    <div className="space-y-4">
      <Panel title={c.id ? 'Edit challenge' : 'New weekly challenge'} hint="Exactly 20 questions are needed to publish. Free to enter: never add an entry fee.">
        <div className="space-y-4">
          <div>
            <label className={label} htmlFor="c-title">Title</label>
            <input id="c-title" className={input} maxLength={100} value={c.title} onChange={(e) => set({ title: e.target.value })} placeholder="Weekly Challenge #1" />
          </div>
          {field('intro', 'Intro (optional)', 2, 400)}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="c-open">Opens</label>
              <input id="c-open" type="datetime-local" className={input} disabled={locked} value={opens} onChange={(e) => setOpens(e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="c-close">Closes</label>
              <input id="c-close" type="datetime-local" className={input} disabled={locked} value={closes} onChange={(e) => setCloses(e.target.value)} />
            </div>
          </div>
          {field('eligibility', 'Who can win')}
          {field('scoringRules', 'Scoring rules')}
          {field('winnerMethod', 'How winners are chosen')}
        </div>
      </Panel>

      <Panel title="Prize" hint="The prize is shown to players only after you confirm it here. Leave it off if nothing is confirmed.">
        <div className="space-y-4">
          <div>
            <label className={label} htmlFor="c-pt">Prize</label>
            <input id="c-pt" className={input} maxLength={120} value={c.prizeTitle} onChange={(e) => set({ prizeTitle: e.target.value })} placeholder="₹500 Amazon voucher for the top 3" />
          </div>
          {field('prizeDetails', 'Prize details')}
          {field('prizeTerms', 'Prize terms', 4, 1500, 'Eligibility, how winners are contacted, deadline to claim, applicable taxes…')}
          <Toggle checked={c.prizeConfirmed} onChange={(v) => set({ prizeConfirmed: v })} title="The prize is confirmed and funded" hint="Turn on only when the prize is arranged. Players see it only then." />
        </div>
      </Panel>

      <Panel title={`Questions (${c.questions.length}/20)`} hint={locked ? 'People have played, so questions can no longer change.' : 'Mark the correct answer for each question.'}>
        <ol className="space-y-4">
          {c.questions.map((q, i) => (
            <li key={i} className="rounded-xl border border-stone-200 p-3">
              <div className="flex items-start gap-2">
                <span className="mt-3 w-6 text-sm font-bold text-stone-500">{i + 1}.</span>
                <div className="flex-1 space-y-2">
                  <input className={input} maxLength={200} disabled={locked} value={q.question} onChange={(e) => setQ(i, { question: e.target.value })} placeholder="Question" aria-label={`Question ${i + 1}`} />
                  {q.options.map((o, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <input type="radio" name={`correct-${i}`} disabled={locked} checked={q.correct === k} onChange={() => setQ(i, { correct: k })} aria-label={`Option ${k + 1} is correct`} className="h-5 w-5 accent-teal-700" />
                      <input className={input} maxLength={80} disabled={locked} value={o} onChange={(e) => setQ(i, { options: q.options.map((x, m) => (m === k ? e.target.value : x)) })} placeholder={`Option ${k + 1}`} />
                      {q.options.length > 2 && !locked && (
                        <button type="button" aria-label="Remove option" className={ghost} onClick={() => setQ(i, { options: q.options.filter((_, m) => m !== k), correct: q.correct >= k && q.correct > 0 ? q.correct - 1 : q.correct })}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                  {!locked && (
                    <div className="flex flex-wrap gap-2">
                      {q.options.length < 4 && <button type="button" className={small} onClick={() => setQ(i, { options: [...q.options, ''] })}><Plus size={14} /> Option</button>}
                      <button type="button" className={small} onClick={() => set({ questions: c.questions.filter((_, j) => j !== i) })}><Trash2 size={14} /> Remove question</button>
                    </div>
                  )}
                  <input className={input} maxLength={300} disabled={locked} value={q.explanation} onChange={(e) => setQ(i, { explanation: e.target.value })} placeholder="Explanation shown with results (optional)" aria-label={`Explanation ${i + 1}`} />
                </div>
              </div>
            </li>
          ))}
        </ol>
        {!locked && c.questions.length < 20 && (
          <button type="button" className={`${small} mt-3`} onClick={() => set({ questions: [...c.questions, blankQ()] })}>
            <Plus size={15} /> Add question
          </button>
        )}
      </Panel>

      <ErrorNote>{act.error}</ErrorNote>
      <div className="flex gap-2">
        <button type="button" onClick={onDone} className={ghost}>Cancel</button>
        <button type="button" disabled={act.busy} onClick={save} className={primary}>{act.busy ? 'Saving…' : 'Save challenge'}</button>
      </div>
    </div>
  );
}

export function ChallengeManager() {
  const list = useLoad(() => listChallenges(), []);
  const [editing, setEditing] = useState<AdminChallenge | null>(null);
  const act = useAction();
  const done = () => {
    setEditing(null);
    list.reload();
  };
  if (editing) return <ChallengeEditor initial={editing} onDone={done} />;

  return (
    <Panel title="Weekly challenges" action={<button type="button" onClick={() => setEditing(blankChallenge())} className={small}><Plus size={15} /> New challenge</button>}>
      {list.error && <Retry error={list.error} onRetry={list.reload} />}
      {!list.data && !list.error && <Loading what="challenges" />}
      <ErrorNote>{act.error}</ErrorNote>
      {list.data && list.data.length === 0 && <EmptyState icon={<Zap size={20} />} title="No challenges yet">Create one with 20 questions, then publish it.</EmptyState>}
      {list.data && list.data.length > 0 && (
        <ul className="divide-y divide-stone-200">
          {list.data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{c.title}</p>
                <p className="mt-0.5 text-sm text-stone-500">
                  <Pill tone={c.status === 'draft' ? 'stone' : c.state === 'open' ? 'green' : c.state === 'results' ? 'teal' : 'amber'}>{c.status === 'draft' ? 'Draft' : c.state}</Pill>{' '}
                  {formatDateTime(c.opensAt)} – {formatDateTime(c.closesAt)} · {c.questions.length}/20 questions · {c.participants} players
                  {c.prizeConfirmed && ' · prize confirmed'}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {c.status !== 'results' && <button type="button" className={small} onClick={() => setEditing(c)}>Edit</button>}
                {c.status === 'draft' && (
                  <button type="button" disabled={act.busy} className={small} onClick={() => act.run(() => setChallengeStatus(c.id, 'published'), list.reload)}>
                    Publish
                  </button>
                )}
                {c.status === 'published' && c.participants === 0 && (
                  <button type="button" disabled={act.busy} className={small} onClick={() => act.run(() => setChallengeStatus(c.id, 'draft'), list.reload)}>
                    Unpublish
                  </button>
                )}
                {c.status === 'published' && c.state === 'closed' && (
                  <button
                    type="button"
                    disabled={act.busy}
                    className={small}
                    onClick={() => {
                      const n = window.prompt('How many winners? (0 to 50; the top accounts by score, earlier submission breaks ties)', '3');
                      if (n == null) return;
                      const note = window.prompt('Note shown with the winners (optional), e.g. how prizes will be delivered', '') ?? '';
                      void act.run(() => announceChallenge(c.id, Number(n), note), list.reload);
                    }}
                  >
                    <Trophy size={15} /> Announce results
                  </button>
                )}
                {c.participants === 0 && (
                  <button type="button" disabled={act.busy} className={small} onClick={() => window.confirm('Delete this challenge?') && act.run(() => deleteChallenge(c.id), list.reload)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ===================================================================== broadcast

export function BroadcastPanel() {
  const [kind, setKind] = useState('update');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [sent, setSent] = useState('');
  const act = useAction();
  return (
    <Panel title="Send a notification" hint="Appears in every signed-in and guest user's notification centre. Use sparingly.">
      <div className="space-y-3">
        <select className={input} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
          <option value="update">Platform update</option>
          <option value="leaderboard">Leaderboard update</option>
          <option value="challenge">Weekly challenge</option>
          <option value="gift">Gift or reward (only if confirmed)</option>
        </select>
        <input className={input} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title" />
        <textarea className={input} rows={2} maxLength={400} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Message (optional)" aria-label="Message" />
        <input className={input} value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link inside the site, e.g. /challenge (optional)" aria-label="Link" />
        <ErrorNote>{act.error}</ErrorNote>
        {sent && <p className="text-sm font-medium text-emerald-700">{sent}</p>}
        <button
          type="button"
          disabled={act.busy || !title.trim()}
          onClick={() =>
            window.confirm('Send this notification to everyone?') &&
            act.run(() => broadcast(kind, title.trim(), body.trim(), link.trim()), () => {
              setSent('Sent.');
              setTitle('');
              setBody('');
              setLink('');
            })
          }
          className={primary}
        >
          <Megaphone size={17} /> Send to everyone
        </button>
      </div>
    </Panel>
  );
}

export function PlayAdminPage() {
  return (
    <div className="space-y-5">
      <Header title="Challenge & notifications" subtitle="Weekly 20-question challenges and messages to users." />
      <ChallengeManager />
      <BroadcastPanel />
      <p className="flex items-center gap-1.5 text-xs text-stone-500">
        <Sparkles size={13} /> Prizes are shown to players only once you mark them confirmed.
      </p>
    </div>
  );
}

