import { Check, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { listCategories, uploadPollImage } from '../lib/admin';
import { resolvePrediction, savePrediction, setPredictionTest, voidPrediction, type AdminPrediction } from '../lib/adminPlay';
import { FORMATS, defaultAnswer, describeAnswer, isChoiceFormat, scoringRule, starterConfig } from '../lib/predictFormats';
import { friendlyError, fromLocalInput, toLocalInput } from '../lib/util';
import type { ContentBlock, Prediction, PredictionAnswer, PredictionConfig, PredictionFormat, RevealCrowd } from '../types';
import { RankOrder } from '../components/predict/inputs';
import { PredictionSlide } from '../components/slides/PredictionSlide';
import { BlockEditor, blockProblems } from './BlockEditor';
import { CreateSwitcher } from './CreateSwitcher';
import { SlidePreview } from './SlidePreview';
import { ErrorNote, Panel, Toggle, ghost, input, label, primary, small, useLoad } from './ui';

export type PredDraft = {
  id?: string;
  question: string;
  details: string;
  categoryId: string;
  closesAt: string;
  points: number;
  format: PredictionFormat;
  config: PredictionConfig;
  blocks: ContentBlock[];
  imageUrl: string;
  confidenceEnabled: boolean;
  revealCrowd: RevealCrowd;
  options: { id?: string; text: string; imageUrl?: string }[];
  hasEntries: boolean;
  isTest: boolean;
};

export const blankPred = (): PredDraft => ({
  isTest: false,
  question: '',
  details: '',
  categoryId: '',
  closesAt: '',
  points: 10,
  format: 'winner',
  config: {},
  blocks: [],
  imageUrl: '',
  confidenceEnabled: true,
  revealCrowd: 'after_entry',
  options: [{ text: '' }, { text: '' }],
  hasEntries: false,
});

export const draftFrom = (p: AdminPrediction, isTest: boolean): PredDraft => ({
  isTest,
  id: p.id,
  question: p.question,
  details: p.details,
  categoryId: p.categoryId ?? '',
  closesAt: toLocalInput(p.closesAt),
  points: p.points,
  format: p.format,
  config: p.config,
  blocks: p.contentBlocks,
  imageUrl: p.imageUrl,
  confidenceEnabled: p.confidenceEnabled,
  revealCrowd: p.revealCrowd,
  options: p.options,
  hasEntries: p.entries > 0,
});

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

const optionLimits = (f: PredictionFormat) => (f === 'yes_no' ? [2, 2] : f === 'winner' ? [2, 3] : [2, 8]);

/** A number field that keeps "empty" as undefined rather than 0. */
function NumField({ id, text, value, onChange, disabled, step }: { id: string; text: string; value: number | undefined; onChange: (v: number | undefined) => void; disabled?: boolean; step?: number }) {
  return (
    <div>
      <label className={label} htmlFor={id}>{text}</label>
      <input id={id} type="number" step={step ?? 'any'} className={input} disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
    </div>
  );
}

function ConfigFields({ d, set }: { d: PredDraft; set: (c: PredictionConfig) => void }) {
  const c = d.config;
  const lock = d.hasEntries;
  const put = (patch: Partial<PredictionConfig>) => set({ ...c, ...patch });
  switch (d.format) {
    case 'exact_number':
    case 'numeric_range':
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <NumField id="cmin" text="Lowest answer" value={c.min} onChange={(min) => put({ min })} disabled={lock} />
          <NumField id="cmax" text="Highest answer" value={c.max} onChange={(max) => put({ max })} disabled={lock} />
          <NumField id="cstep" text="Step" value={c.step} onChange={(step) => put({ step })} disabled={lock} />
          <div>
            <label className={label} htmlFor="cunit">Unit (optional)</label>
            <input id="cunit" className={input} maxLength={20} disabled={lock} value={c.unit ?? ''} onChange={(e) => put({ unit: e.target.value })} placeholder="runs, ₹ crore, votes…" />
          </div>
          {d.format === 'exact_number' ? (
            <NumField id="ctol" text="Half points within (0 = exact only)" value={c.tolerance} onChange={(tolerance) => put({ tolerance })} disabled={lock} />
          ) : (
            <NumField id="cwidth" text="Widest range allowed" value={c.max_width} onChange={(max_width) => put({ max_width })} disabled={lock} />
          )}
        </div>
      );
    case 'percentage':
      return <NumField id="cptol" text="Full points within (percentage points, 1–50)" value={c.tolerance} onChange={(tolerance) => put({ tolerance })} disabled={lock} step={1} />;
    case 'score':
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="cta">First side</label>
            <input id="cta" className={input} maxLength={40} disabled={lock} value={c.team_a ?? ''} onChange={(e) => put({ team_a: e.target.value })} placeholder="India" />
          </div>
          <div>
            <label className={label} htmlFor="ctb">Second side</label>
            <input id="ctb" className={input} maxLength={40} disabled={lock} value={c.team_b ?? ''} onChange={(e) => put({ team_b: e.target.value })} placeholder="Australia" />
          </div>
          <NumField id="csmax" text="Highest score per side" value={c.max} onChange={(max) => put({ max })} disabled={lock} step={1} />
          <NumField id="cshare" text="Right result, wrong score: % of points (0–90)" value={c.outcome_share} onChange={(outcome_share) => put({ outcome_share })} disabled={lock} step={5} />
        </div>
      );
    case 'date':
      return (
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={label} htmlFor="cfrom">Earliest date</label>
            <input id="cfrom" type="date" className={input} disabled={lock} value={c.min_date ?? ''} onChange={(e) => put({ min_date: e.target.value })} />
          </div>
          <div>
            <label className={label} htmlFor="cto">Latest date</label>
            <input id="cto" type="date" className={input} disabled={lock} value={c.max_date ?? ''} onChange={(e) => put({ max_date: e.target.value })} />
          </div>
          <NumField id="cdtol" text="Half points within (days)" value={c.tolerance_days} onChange={(tolerance_days) => put({ tolerance_days })} disabled={lock} step={1} />
        </div>
      );
    case 'ranking': {
      const items = c.items ?? [];
      return (
        <div>
          <p className={label}>Items to rank (3 to 8)</p>
          <div className="space-y-2">
            {items.map((it, i) => (
              <div key={i} className="flex gap-2">
                <input className={input} maxLength={60} disabled={lock} value={it} aria-label={`Item ${i + 1}`} onChange={(e) => put({ items: items.map((x, j) => (j === i ? e.target.value : x)) })} />
                {items.length > 3 && !lock && (
                  <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => put({ items: items.filter((_, j) => j !== i) })} className={small}>
                    <X size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {items.length < 8 && !lock && (
            <button type="button" onClick={() => put({ items: [...items, ''] })} className={`${small} mt-2`}>
              <Plus size={15} /> Add item
            </button>
          )}
        </div>
      );
    }
    case 'range_choice':
      return (
        <div>
          <label className={label} htmlFor="crunit">Unit shown with the ranges (optional)</label>
          <input id="crunit" className={input} maxLength={20} disabled={lock} value={c.unit ?? ''} onChange={(e) => put({ unit: e.target.value })} placeholder="runs" />
        </div>
      );
    default:
      return null;
  }
}

function UploadButton({ onUrl, children, disabled }: { onUrl: (url: string) => void; children: React.ReactNode; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <span>
      <label className={`${small} cursor-pointer ${busy || disabled ? 'pointer-events-none opacity-50' : ''}`}>
        <ImagePlus size={15} /> {busy ? 'Uploading…' : children}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          disabled={busy || disabled}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            setError('');
            try {
              onUrl(await uploadPollImage(f));
            } catch (err) {
              setError(friendlyError(err));
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <ErrorNote>{error}</ErrorNote>
    </span>
  );
}

export function PredictionEditor({ draft, onDone }: { draft: PredDraft; onDone: () => void }) {
  const [d, setD] = useState<PredDraft>(() => (draft.id ? draft : { ...draft, config: Object.keys(draft.config).length ? draft.config : starterConfig(draft.format) }));
  const cats = useLoad(() => listCategories(), []);
  const act = useAction();
  const [showPreview, setShowPreview] = useState(false);
  const set = (p: Partial<PredDraft>) => setD((prev) => ({ ...prev, ...p }));
  const choice = isChoiceFormat(d.format);
  const [minOpts, maxOpts] = optionLimits(d.format);

  function pickFormat(f: PredictionFormat) {
    let options = d.options;
    if (f === 'yes_no') options = [{ text: 'Yes' }, { text: 'No' }];
    else if (isChoiceFormat(f)) {
      if (d.format === 'yes_no') options = [];
      options = options.slice(0, optionLimits(f)[1]);
      while (options.length < 2) options = [...options, { text: '' }];
    }
    set({ format: f, config: starterConfig(f), options });
  }

  const save = (status: 'draft' | 'open') => {
    const problems = blockProblems(d.blocks);
    if (problems.length) {
      act.setError(problems.join(' '));
      return;
    }
    return act.run(
      async () => {
        const { id } = await savePrediction({
          id: d.id,
          question: d.question.trim(),
          details: d.details.trim(),
          categoryId: d.categoryId || null,
          closesAt: fromLocalInput(d.closesAt) ?? '',
          points: d.points,
          status,
          format: d.format,
          config: d.format === 'ranking' ? { ...d.config, items: (d.config.items ?? []).map((x) => x.trim()) } : d.config,
          contentBlocks: d.blocks,
          imageUrl: d.imageUrl,
          confidenceEnabled: d.confidenceEnabled,
          revealCrowd: d.revealCrowd,
          options: choice ? d.options.map((o) => ({ id: o.id, text: o.text.trim(), imageUrl: o.imageUrl })) : [],
        });
        if (d.isTest !== draft.isTest) await setPredictionTest(id, d.isTest);
      },
      onDone,
    );
  };

  const cat = cats.data?.find((c) => c.id === d.categoryId);
  const preview: Prediction = {
    id: 'preview',
    slug: 'preview',
    question: d.question.trim() || 'Your prediction question appears here',
    details: d.details.trim() || null,
    format: d.format,
    config: d.config,
    contentBlocks: d.blocks,
    imageUrl: d.imageUrl || null,
    confidenceEnabled: d.confidenceEnabled,
    revealCrowd: d.revealCrowd,
    category: cat ? { slug: cat.slug, name: cat.name } : null,
    closesAt: fromLocalInput(d.closesAt) ?? new Date(Date.now() + 864e5).toISOString(),
    state: 'open',
    points: d.points,
    options: choice ? d.options.map((o, i) => ({ id: `preview-${i}`, text: o.text.trim() || `Option ${i + 1}`, imageUrl: o.imageUrl || null })) : [],
    entries: 0,
    counts: null,
    crowd: null,
    myOptionId: null,
    myAnswer: null,
    myConfidence: null,
    myPoints: null,
    predictedAt: null,
    resolvedOptionId: null,
    resolvedValue: null,
    resolutionNote: null,
    resolutionSource: null,
    resolvedAt: null,
    isTest: d.isTest,
  };
  const previewKey = `${d.format}-${JSON.stringify(d.config)}`;

  return (
    <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-8">
      <div className="min-w-0">
        {!d.id && <CreateSwitcher current="prediction" />}
        <Panel title={d.id ? 'Edit prediction' : 'New prediction'} hint="Only use events whose outcome you can verify from a public source.">
          <div className="space-y-5">
            <div>
              <label className={label} htmlFor="pq">Question</label>
              <input id="pq" className={input} maxLength={200} value={d.question} disabled={d.hasEntries} onChange={(e) => set({ question: e.target.value })} placeholder="Who will win the final?" />
            </div>
            <div>
              <label className={label} htmlFor="pd">Details (optional)</label>
              <textarea id="pd" rows={2} className={input} maxLength={600} value={d.details} onChange={(e) => set({ details: e.target.value })} placeholder="How the result will be decided and which source counts." />
            </div>

            <div>
              <p className={label}>Format</p>
              <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Format">
                {FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={d.format === f.id}
                    disabled={d.hasEntries}
                    onClick={() => pickFormat(f.id)}
                    className={`rounded-xl border p-3 text-left disabled:opacity-50 ${d.format === f.id ? 'border-teal-700 bg-teal-50 ring-1 ring-teal-700' : 'border-stone-300 bg-white hover:bg-stone-50'}`}
                  >
                    <span className="block text-sm font-bold">{f.label}</span>
                    <span className="block text-xs text-stone-500">{f.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            {choice && (
              <div>
                <p className={label}>Options ({minOpts === maxOpts ? minOpts : `${minOpts} to ${maxOpts}`})</p>
                <div className="space-y-2">
                  {d.options.map((o, i) => (
                    <div key={i} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
                      {o.imageUrl && <img src={o.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" />}
                      <input
                        className={input}
                        maxLength={80}
                        disabled={d.hasEntries}
                        value={o.text}
                        aria-label={`Option ${i + 1}`}
                        placeholder={d.format === 'range_choice' ? 'e.g. 200 to 249' : d.format === 'winner' && i === 2 ? 'Draw' : `Option ${i + 1}`}
                        onChange={(e) => set({ options: d.options.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })}
                      />
                      {!d.hasEntries &&
                        (o.imageUrl ? (
                          <button type="button" className={small} onClick={() => set({ options: d.options.map((x, j) => (j === i ? { ...x, imageUrl: '' } : x)) })}>
                            Remove picture
                          </button>
                        ) : (
                          <UploadButton onUrl={(url) => set({ options: d.options.map((x, j) => (j === i ? { ...x, imageUrl: url } : x)) })}>Picture</UploadButton>
                        ))}
                      {d.options.length > minOpts && !d.hasEntries && (
                        <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => set({ options: d.options.filter((_, j) => j !== i) })} className={small}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {d.options.length < maxOpts && !d.hasEntries && (
                  <button type="button" onClick={() => set({ options: [...d.options, { text: '' }] })} className={`${small} mt-2`}>
                    <Plus size={15} /> {d.format === 'winner' ? 'Add a draw option' : 'Add option'}
                  </button>
                )}
                {d.format === 'custom' && <p className="mt-1.5 text-sm text-stone-500">When you record the result you can mark more than one option as right.</p>}
              </div>
            )}

            <ConfigFields d={d} set={(config) => set({ config })} />

            <div className="rounded-xl bg-stone-50 p-3 text-sm">
              <p className="font-semibold">Scoring, as players will see it</p>
              <p className="mt-1 text-stone-700">{scoringRule({ format: d.format, points: d.points, config: d.config })}</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className={label} htmlFor="pc">Predictions close</label>
                <input id="pc" type="datetime-local" className={input} value={d.closesAt} onChange={(e) => set({ closesAt: e.target.value })} />
              </div>
              <div>
                <label className={label} htmlFor="pp">Points</label>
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

            <div>
              <p className={label}>Cover picture (optional)</p>
              <div className="flex flex-wrap items-center gap-2">
                {d.imageUrl && <img src={d.imageUrl} alt="" className="h-16 w-28 rounded-lg object-cover" />}
                <UploadButton onUrl={(imageUrl) => set({ imageUrl })}>{d.imageUrl ? 'Replace' : 'Upload'}</UploadButton>
                {d.imageUrl && (
                  <button type="button" className={small} onClick={() => set({ imageUrl: '' })}>
                    Remove
                  </button>
                )}
              </div>
            </div>

            <BlockEditor blocks={d.blocks} onChange={(blocks) => set({ blocks })} />

            <Toggle
              checked={d.confidenceEnabled}
              onChange={(confidenceEnabled) => set({ confidenceEnabled })}
              title="Ask how sure people are"
              hint={d.hasEntries && !d.confidenceEnabled ? 'Can only be turned off once people have predicted.' : 'Optional for players, shown with their call. It does not change points.'}
            />
            <div>
              <label className={label} htmlFor="prev">Show how others predicted</label>
              <select id="prev" className={input} value={d.revealCrowd} onChange={(e) => set({ revealCrowd: e.target.value as RevealCrowd })}>
                <option value="after_entry">After each person makes their own call</option>
                <option value="after_lock">Only when predictions close</option>
                <option value="after_result">Only once the result is verified</option>
              </select>
              <p className="mt-1.5 text-sm text-stone-500">Nobody sees the crowd before making their own call, so it cannot sway their choice.</p>
            </div>

            {d.hasEntries ? (
              <p className="text-sm text-stone-500">{d.isTest ? 'Test content.' : 'Real content.'} That cannot change once people have predicted.</p>
            ) : (
              <Toggle checked={d.isTest} onChange={(isTest) => set({ isTest })} title="Test content" hint="Carries a Test label. Can be hidden, reset or deleted together with all other test content." />
            )}

            <p className="text-sm text-stone-500">Free to play. No entry fee, stake or cash prize: points have no money value.</p>
            <ErrorNote>{act.error}</ErrorNote>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onDone} className={ghost}>Cancel</button>
              <button type="button" disabled={act.busy} onClick={() => void save('draft')} className={ghost}>Save draft</button>
              <button type="button" disabled={act.busy} onClick={() => void save('open')} className={primary}>{act.busy ? 'Saving…' : 'Open for predictions'}</button>
            </div>
          </div>
        </Panel>
      </div>

      <aside className="mt-6 xl:mt-0">
        <div className="xl:sticky xl:top-4">
          <button type="button" onClick={() => setShowPreview(!showPreview)} aria-expanded={showPreview} className={`${ghost} w-full xl:hidden`}>
            {showPreview ? 'Hide preview' : 'Show preview'}
          </button>
          <div className={`${showPreview ? 'mt-3 block' : 'hidden'} xl:mt-0 xl:block`}>
            <SlidePreview note="Not saved yet. Entry counts and the crowd stay empty in the preview.">
              <PredictionSlide key={previewKey} p={preview} onUpdate={() => {}} onRefresh={() => {}} onGo={() => {}} index={0} total={1} />
            </SlidePreview>
          </div>
        </div>
      </aside>
    </div>
  );
}

/** Records the verified result in the shape of the format, then the server awards points. */
export function ResolveBox({ p, onDone }: { p: AdminPrediction; onDone: () => void }) {
  const choice = isChoiceFormat(p.format);
  const [option, setOption] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [value, setValue] = useState<PredictionAnswer>(() => (p.format === 'ranking' ? defaultAnswer({ format: p.format, config: p.config }) : {}));
  const [note, setNote] = useState('');
  const [source, setSource] = useState('');
  const act = useAction();

  const shape = { format: p.format, config: p.config, options: p.options.map((o) => ({ ...o, imageUrl: o.imageUrl || null })) };
  const result: { optionId: string } | { value: PredictionAnswer } | null =
    p.format === 'custom'
      ? picked.length
        ? picked.length === 1
          ? { optionId: picked[0] }
          : { value: { option_ids: picked } }
        : null
      : choice
        ? option
          ? { optionId: option }
          : null
        : p.format === 'date'
          ? value.date
            ? { value }
            : null
          : p.format === 'score'
            ? Number.isInteger(value.a) && Number.isInteger(value.b)
              ? { value }
              : null
            : p.format === 'ranking'
              ? { value }
              : typeof value.value === 'number' && Number.isFinite(value.value)
                ? { value: { value: value.value } }
                : null;
  const resultText = !result ? '' : 'optionId' in result ? describeAnswer(shape, null, result.optionId) : describeAnswer(shape, result.value);
  const num = (v: string) => (v === '' ? undefined : Number(v));

  return (
    <div className="mt-3 space-y-3 rounded-xl bg-stone-50 p-3">
      <p className="text-sm font-semibold">Record the verified result</p>
      {choice && p.format !== 'custom' && (
        <select className={input} value={option} onChange={(e) => setOption(e.target.value)} aria-label="Winning option">
          <option value="">Which option happened?</option>
          {p.options.map((o) => (
            <option key={o.id} value={o.id}>{o.text}</option>
          ))}
        </select>
      )}
      {p.format === 'custom' && (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-sm text-stone-600">Tick every option that turned out right.</legend>
          {p.options.map((o) => (
            <label key={o.id} className="flex min-h-10 items-center gap-2 rounded-lg bg-white px-3">
              <input type="checkbox" checked={picked.includes(o.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, o.id] : picked.filter((x) => x !== o.id))} />
              {o.text}
            </label>
          ))}
        </fieldset>
      )}
      {(p.format === 'exact_number' || p.format === 'percentage' || p.format === 'numeric_range') && (
        <div>
          <label className={label} htmlFor={`rv-${p.id}`}>
            The actual {p.format === 'percentage' ? 'percentage' : 'number'}
            {p.config.unit ? ` (${p.config.unit})` : ''}
          </label>
          <input id={`rv-${p.id}`} type="number" step="any" className={input} value={value.value ?? ''} onChange={(e) => setValue({ value: num(e.target.value) })} />
        </div>
      )}
      {p.format === 'score' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={label} htmlFor={`ra-${p.id}`}>{p.config.team_a}</label>
            <input id={`ra-${p.id}`} type="number" min={0} step={1} className={input} value={value.a ?? ''} onChange={(e) => setValue({ ...value, a: num(e.target.value) })} />
          </div>
          <div>
            <label className={label} htmlFor={`rb-${p.id}`}>{p.config.team_b}</label>
            <input id={`rb-${p.id}`} type="number" min={0} step={1} className={input} value={value.b ?? ''} onChange={(e) => setValue({ ...value, b: num(e.target.value) })} />
          </div>
        </div>
      )}
      {p.format === 'date' && (
        <div>
          <label className={label} htmlFor={`rd-${p.id}`}>The actual date</label>
          <input id={`rd-${p.id}`} type="date" className={input} value={value.date ?? ''} onChange={(e) => setValue({ date: e.target.value || undefined })} />
        </div>
      )}
      {p.format === 'ranking' && (
        <div>
          <p className={label}>The actual order</p>
          <RankOrder order={value.order ?? []} items={p.config.items ?? []} onChange={(order) => setValue({ order })} />
        </div>
      )}
      <textarea rows={2} className={input} value={note} maxLength={400} onChange={(e) => setNote(e.target.value)} placeholder="What happened and how it was verified (shown to everyone)" aria-label="Resolution note" />
      <input type="url" className={input} value={source} onChange={(e) => setSource(e.target.value)} placeholder="https:// source (recommended)" aria-label="Source link" />
      <ErrorNote>{act.error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={act.busy || !result}
          onClick={() =>
            result &&
            window.confirm(`Record “${resultText}” as the verified result, award points by the scoring rule and notify all entrants? This cannot be undone.`) &&
            act.run(() => resolvePrediction(p.id, result, note, source), onDone)
          }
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
