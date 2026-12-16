import { Check, ExternalLink, Lock, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { answerProblem, crowdSummary, defaultAnswer, describeAnswer, describeResult, isChoiceFormat, scoringRule } from '../../lib/predictFormats';
import { submitPrediction } from '../../lib/play';
import { percentages } from '../../lib/results';
import { formatCount, formatDateTime, friendlyError } from '../../lib/util';
import type { Prediction, PredictionAnswer } from '../../types';
import { ConfidenceMeter, DateInput, NumberInput, RangeInput, RankOrder, ScoreInput } from './inputs';

const LETTERS = 'ABCDEFGH';

export const hasPredicted = (p: Prediction) => !!(p.myOptionId || p.myAnswer);

function rightOptionIds(p: Prediction): string[] {
  if (p.state !== 'resolved') return [];
  return p.resolvedValue?.option_ids ?? (p.resolvedOptionId ? [p.resolvedOptionId] : []);
}

/** Your result, in words, once a prediction has one. */
export function outcomeText(p: Prediction): { text: string; good: boolean } | null {
  if (!hasPredicted(p)) return null;
  if (p.state === 'resolved') {
    if (p.myPoints && p.myPoints >= p.points) return { text: `You called it · +${p.myPoints} points`, good: true };
    if (p.myPoints && p.myPoints > 0) return { text: `Close call · +${p.myPoints} points`, good: true };
    return { text: 'Not this time', good: false };
  }
  if (p.state === 'void') return { text: 'No points (cancelled)', good: false };
  return { text: 'Your prediction is in', good: true };
}

function revealHint(p: Prediction) {
  if (p.revealCrowd === 'after_lock') return 'You will see how others predicted when predictions close.';
  if (p.revealCrowd === 'after_result') return 'You will see how others predicted once the result is verified.';
  return 'You will see how others predicted after you make your call.';
}

/**
 * Making a prediction, in any format, and everything after: your call, how
 * others predicted (only when the prediction allows it), and the verified
 * result. Drawn on a light surface so it works on a page and inside a slide.
 */
export function PredictionPlay({ p, onUpdate, onRefresh }: { p: Prediction; onUpdate: (p: Prediction) => void; onRefresh?: () => void }) {
  const choice = isChoiceFormat(p.format);
  const predicted = hasPredicted(p);
  const canPredict = p.state === 'open' && !predicted;
  const [optionId, setOptionId] = useState<string | null>(null);
  const [answer, setAnswer] = useState<PredictionAnswer>(() => defaultAnswer(p));
  const [confidence, setConfidence] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const problem = choice ? (optionId ? null : 'Pick an answer first.') : answerProblem(p, answer);
  // The confirm step takes the place of the answers instead of appearing under
  // them: on a slide, a panel that grows would push its own button off screen.
  const asking = canPredict && confirming && !problem;
  const pendingText = choice ? describeAnswer(p, null, optionId) : describeAnswer(p, answer);

  async function submit() {
    if (busy || problem) return;
    setBusy(true);
    setError('');
    try {
      onUpdate(await submitPrediction(p.id, choice ? { optionId: optionId! } : { answer }, p.confidenceEnabled ? confidence : null));
      setConfirming(false);
    } catch (err) {
      setError(friendlyError(err));
      // The deadline may have passed while this was open: show the current state.
      onRefresh?.();
    } finally {
      setBusy(false);
    }
  }

  const right = rightOptionIds(p);
  const counts = choice && p.counts ? p.options.map((o) => p.counts?.[o.id] ?? 0) : null;
  const pcts = counts ? percentages(counts) : null;
  const crowdText = !choice ? crowdSummary(p, p.crowd) : null;
  const outcome = outcomeText(p);
  const result = describeResult(p);

  return (
    <div className="text-cocoa">
      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-300">
        <Sparkles size={13} className="mt-0.5 shrink-0 text-brand-500" aria-hidden />
        <span>{scoringRule(p)}</span>
      </p>

      {/* Choice formats: the options are the input, and later the results. */}
      {choice && !asking && (
        <div className={`mt-3 ${(p.format === 'winner' || p.format === 'yes_no') && p.options.length <= 3 ? `grid gap-2 ${p.options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}` : 'flex flex-col gap-2'}`}>
          {p.options.map((o, i) => {
            const mine = p.myOptionId === o.id;
            const selected = optionId === o.id;
            const isRight = right.includes(o.id);
            const big = p.format === 'winner' || p.format === 'yes_no';
            return (
              <button
                key={o.id}
                type="button"
                disabled={!canPredict || busy}
                onClick={() => {
                  setOptionId(o.id);
                  setConfirming(false);
                }}
                aria-pressed={canPredict ? selected : undefined}
                className={`slab relative overflow-hidden rounded-2xl border text-left font-semibold ${
                  isRight ? 'border-teal-700 bg-[#E3F7F3]' : mine || selected ? 'border-brand-500 bg-[#FFF1E8]' : 'border-ink-600 bg-white'
                } ${canPredict ? 'hover:border-brand-500' : ''} ${big ? 'flex min-h-[88px] flex-col items-center justify-center px-2 py-3 text-center' : 'px-3 py-2.5'}`}
              >
                {pcts && <span aria-hidden className="bar-fill absolute inset-y-0 left-0 bg-ink-700/70" style={{ width: `${pcts[i]}%` }} />}
                {big ? (
                  <span className="relative flex max-w-full flex-col items-center gap-1 text-center">
                    {o.imageUrl && <img src={o.imageUrl} alt="" className="h-12 w-12 rounded-full object-cover" loading="lazy" />}
                    <span className={`max-w-full break-words font-display font-extrabold leading-tight ${p.options.length === 3 ? 'text-[15px]' : 'text-lg'}`}>{o.text}</span>
                    {pcts && <span className="text-sm tabular-nums">{pcts[i]}%</span>}
                    {(mine || isRight) && (
                      <span className="flex items-center gap-1 text-[11px] font-bold">
                        {isRight && <Check size={12} strokeWidth={3.5} className="text-teal-700" />}
                        {isRight ? 'Result' : ''}
                        {isRight && mine ? ' · ' : ''}
                        {mine ? 'Your call' : ''}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="relative flex items-center gap-3">
                    <span className={`slab-key ${isRight ? 'bg-teal-700 text-white' : mine || selected ? 'bg-brand-500 text-cocoa' : 'bg-cocoa text-cream'}`} aria-hidden>
                      {isRight ? <Check size={15} strokeWidth={3.5} /> : LETTERS[i]}
                    </span>
                    {o.imageUrl && <img src={o.imageUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" loading="lazy" />}
                    <span className="min-w-0 flex-1">
                      {o.text}
                      {mine && <span className="ml-2 rounded-full bg-brand-500 px-2 py-0.5 text-xs">Your call</span>}
                      {isRight && <span className="sr-only"> (verified result)</span>}
                    </span>
                    {pcts && <span className="shrink-0 text-sm tabular-nums">{pcts[i]}%</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Answer formats: an input while open, then your answer. */}
      {!choice && canPredict && !asking && (
        <div className="mt-3">
          {(p.format === 'exact_number' || p.format === 'percentage') && (
            <NumberInput
              value={answer.value}
              onChange={(value) => setAnswer({ value })}
              min={p.format === 'percentage' ? 0 : (p.config.min ?? 0)}
              max={p.format === 'percentage' ? 100 : (p.config.max ?? 100)}
              step={p.format === 'percentage' ? 1 : (p.config.step ?? 1)}
              unit={p.format === 'percentage' ? '%' : p.config.unit}
              label="Your number"
              disabled={busy}
            />
          )}
          {p.format === 'numeric_range' && <RangeInput answer={answer} onChange={setAnswer} config={p.config} disabled={busy} />}
          {p.format === 'score' && <ScoreInput answer={answer} onChange={setAnswer} config={p.config} disabled={busy} />}
          {p.format === 'date' && <DateInput answer={answer} onChange={setAnswer} config={p.config} disabled={busy} />}
          {p.format === 'ranking' && <RankOrder order={answer.order ?? []} items={p.config.items ?? []} onChange={(order) => setAnswer({ order })} disabled={busy} />}
        </div>
      )}

      {canPredict && p.confidenceEnabled && !asking && (
        <div className="mt-4">
          <ConfidenceMeter value={confidence} onChange={setConfidence} disabled={busy} />
        </div>
      )}

      {canPredict && (
        <div className="mt-4">
          {asking ? (
            <div role="dialog" aria-label="Confirm prediction" className="animate-reveal rounded-2xl border border-brand-500 bg-white p-3.5">
              <p className="font-semibold">Lock in “{pendingText}”{confidence ? ` at ${confidence}% sure` : ''}?</p>
              <p className="mt-1 text-sm text-ink-300">You cannot change a prediction after you submit it.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => void submit()} disabled={busy} className="flex-1 rounded-xl bg-brand-500 px-4 py-3 text-sm font-bold hover:bg-brand-600 disabled:opacity-60">
                  {busy ? 'Submitting…' : 'Lock it in'}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="rounded-xl bg-ink-700 px-4 py-3 text-sm font-semibold hover:bg-ink-600">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                disabled={!!problem || busy}
                onClick={() => setConfirming(true)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-cocoa px-4 py-3.5 text-[15px] font-bold text-cream hover:bg-bark disabled:opacity-45"
              >
                <Lock size={16} /> Lock in my prediction
              </button>
              {problem && !choice && <p className="mt-1.5 text-xs font-medium text-brand-700">{problem}</p>}
            </>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      {predicted && (
        <div className="mt-4 rounded-2xl bg-ink-900 px-3.5 py-3 text-sm">
          <p>
            <span className="text-ink-300">Your call: </span>
            <span className="font-semibold">{describeAnswer(p, p.myAnswer, p.myOptionId)}</span>
            {p.myConfidence && (
              <span className="text-ink-300">
                {' '}
                · {p.myConfidence}% sure
              </span>
            )}
          </p>
          {outcome && <p className={`mt-1 font-semibold ${outcome.good ? 'text-teal-700' : 'text-ink-300'}`}>{outcome.text}</p>}
        </div>
      )}

      {/* How others predicted: never before the prediction's own reveal rule allows it. */}
      {pcts && <p className="mt-2 text-xs text-ink-300">How {p.entries === 1 ? '1 person' : `${formatCount(p.entries)} people`} predicted. This is not a forecast of the result.</p>}
      {crowdText && (
        <p className="mt-3 rounded-2xl border border-ink-600 bg-white px-3.5 py-2.5 text-sm">
          <span className="font-semibold">How others predicted: </span>
          {crowdText} <span className="text-xs text-ink-300">Not a forecast of the result.</span>
        </p>
      )}
      {!pcts && !crowdText && p.state !== 'resolved' && p.state !== 'void' && <p className="mt-3 text-xs text-ink-300">{revealHint(p)}</p>}

      {(p.state === 'resolved' || p.state === 'void') && (
        <section className="mt-4 animate-reveal rounded-2xl border border-ink-600 bg-white p-3.5 text-sm">
          <p className="font-semibold">{p.state === 'resolved' ? 'Verified result' : 'Cancelled'}</p>
          {result && !choice && <p className="mt-1 font-display text-xl font-extrabold">{result}</p>}
          {p.resolutionNote && <p className="mt-1 leading-relaxed">{p.resolutionNote}</p>}
          {p.resolutionSource && (
            <a href={p.resolutionSource} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-brand-700 hover:text-cocoa">
              Source <ExternalLink size={13} />
            </a>
          )}
          {p.resolvedAt && <p className="mt-2 text-xs text-ink-300">{formatDateTime(p.resolvedAt)}</p>}
        </section>
      )}
    </div>
  );
}
