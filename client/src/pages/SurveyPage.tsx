import { Check, Megaphone, RotateCcw } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BrandMark } from '../components/Shell';
import { fetchPublicSurvey, submitSurvey, type Answer, type PublicSurvey } from '../lib/research';
import { friendlyError } from '../lib/util';

type Draft = { option?: string; options?: string[]; rating?: number; ranking?: string[] };

const choice = (selected: boolean) =>
  `flex min-h-12 w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-base font-medium transition-colors ${
    selected ? 'border-teal-700 bg-teal-50 text-cocoa' : 'border-ink-600 bg-white text-cocoa hover:border-teal-700/50'
  }`;

/** A sponsored research survey. Clearly labelled, and kept apart from public polls. */
export function SurveyPage() {
  const { slug = '' } = useParams();
  const [survey, setSurvey] = useState<PublicSurvey | null | undefined>(undefined);
  const [answers, setAnswers] = useState<Record<string, Draft>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetchPublicSurvey(slug).then(setSurvey, (e) => {
      setError(friendlyError(e));
      setSurvey(null);
    });
  }, [slug]);

  useEffect(() => {
    if (survey) document.title = `${survey.title} · ${survey.sponsorLabel}`;
  }, [survey]);

  const set = (id: string, d: Draft) => setAnswers((a) => ({ ...a, [id]: d }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!survey) return;
    setError('');
    const list: Answer[] = [];
    for (const q of survey.questions) {
      const a = answers[q.id];
      const answered =
        (q.kind === 'yes_no' || q.kind === 'single_choice') ? !!a?.option :
        q.kind === 'multi_choice' ? !!a?.options?.length :
        q.kind === 'rating' ? !!a?.rating :
        (a?.ranking?.length ?? 0) === q.options.length;
      if (!answered) {
        if (q.required) {
          setError('Please answer every question marked required.');
          document.getElementById(`q-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        continue;
      }
      if (q.kind === 'yes_no' || q.kind === 'single_choice') list.push({ question_id: q.id, option_id: a.option });
      else if (q.kind === 'multi_choice') list.push({ question_id: q.id, option_ids: a.options });
      else if (q.kind === 'rating') list.push({ question_id: q.id, rating: a.rating });
      else list.push({ question_id: q.id, ranking: a.ranking });
    }
    setBusy(true);
    try {
      await submitSurvey(survey.slug, list);
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      const m = friendlyError(err);
      if (/already answered/i.test(m)) setDone(true);
      else setError(m);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-ink-900 text-cocoa">
      <header className="border-b border-ink-600 bg-white/80">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <BrandMark />
          <Link to="/" className="text-sm font-semibold text-teal-800 hover:underline">Public polls</Link>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-6 pb-16">
        {survey === undefined && <p className="py-16 text-center text-stone-600">Loading…</p>}
        {survey === null && (
          <div className="py-16 text-center">
            <p className="font-display text-xl font-bold">This survey is not available</p>
            <p className="mt-2 text-stone-600">{error || 'The link may be wrong, or the survey has not started.'}</p>
          </div>
        )}
        {survey && (
          <>
            <p className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
              <Megaphone size={15} aria-hidden /> {survey.sponsorLabel}
            </p>
            <h1 className="mt-3 font-display text-2xl font-bold leading-tight md:text-3xl">{survey.title}</h1>
            {survey.intro && <p className="mt-2 whitespace-pre-line text-stone-700">{survey.intro}</p>}
            <p className="mt-3 text-sm text-stone-600">
              This is sponsored research, separate from KyaBolte's public polls. Your answers are anonymous: no name, email or phone number is asked for, and the sponsor sees only combined results.
            </p>

            {done || survey.alreadyResponded ? (
              <div className="mt-8 rounded-3xl border border-ink-600 bg-white p-6 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-teal-700 text-white"><Check size={24} /></span>
                <p className="mt-3 font-display text-xl font-bold">Thank you!</p>
                <p className="mt-1 text-stone-600">Your answers have been recorded. Each person can respond once.</p>
                <Link to="/" className="mt-5 inline-flex min-h-12 items-center rounded-2xl bg-brand-500 px-5 font-semibold text-cocoa hover:bg-brand-600">See today's polls</Link>
              </div>
            ) : !survey.accepting ? (
              <div className="mt-8 rounded-3xl border border-ink-600 bg-white p-6 text-center">
                <p className="font-display text-xl font-bold">This survey is closed</p>
                <p className="mt-1 text-stone-600">It is not accepting responses right now.</p>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-6 space-y-5" noValidate>
                {survey.questions.map((q, i) => {
                  const a = answers[q.id] ?? {};
                  return (
                    <fieldset key={q.id} id={`q-${q.id}`} className="rounded-3xl border border-ink-600 bg-white p-4 md:p-5">
                      <legend className="sr-only">{q.prompt}</legend>
                      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                        Question {i + 1} of {survey.questions.length}{q.required ? ' · required' : ' · optional'}
                      </p>
                      <p aria-hidden className="mt-1 text-lg font-semibold leading-snug">{q.prompt}</p>

                      {(q.kind === 'yes_no' || q.kind === 'single_choice') && (
                        <div role="radiogroup" aria-label={q.prompt} className="mt-3 grid gap-2">
                          {q.options.map((o) => (
                            <button key={o.id} type="button" role="radio" aria-checked={a.option === o.id} className={choice(a.option === o.id)} onClick={() => set(q.id, { option: o.id })}>
                              <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${a.option === o.id ? 'border-teal-700 bg-teal-700' : 'border-stone-400'}`}>{a.option === o.id && <span className="h-2 w-2 rounded-full bg-white" />}</span>
                              {o.text}
                            </button>
                          ))}
                        </div>
                      )}

                      {q.kind === 'multi_choice' && (
                        <div className="mt-3 grid gap-2">
                          <p className="text-sm text-stone-600">Choose all that apply.</p>
                          {q.options.map((o) => {
                            const on = a.options?.includes(o.id) ?? false;
                            return (
                              <button key={o.id} type="button" role="checkbox" aria-checked={on} className={choice(on)} onClick={() => set(q.id, { options: on ? (a.options ?? []).filter((x) => x !== o.id) : [...(a.options ?? []), o.id] })}>
                                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-400'}`}>{on && <Check size={14} />}</span>
                                {o.text}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.kind === 'rating' && (
                        <div className="mt-3">
                          <div role="radiogroup" aria-label={q.prompt} className="flex flex-wrap gap-2">
                            {Array.from({ length: q.ratingMax ?? 5 }, (_, k) => k + 1).map((v) => (
                              <button key={v} type="button" role="radio" aria-checked={a.rating === v} onClick={() => set(q.id, { rating: v })} className={`grid h-12 w-12 place-items-center rounded-2xl border-2 text-base font-semibold ${a.rating === v ? 'border-teal-700 bg-teal-700 text-white' : 'border-ink-600 bg-white hover:border-teal-700/50'}`}>
                                {v}
                              </button>
                            ))}
                          </div>
                          <p className="mt-1.5 flex justify-between text-xs text-stone-500" style={{ maxWidth: `${(q.ratingMax ?? 5) * 56}px` }}><span>1 = lowest</span><span>{q.ratingMax} = highest</span></p>
                        </div>
                      )}

                      {q.kind === 'preference' && (
                        <div className="mt-3">
                          <p className="text-sm text-stone-600">Tap the options in order of preference, favourite first.</p>
                          <div className="mt-2 grid gap-2">
                            {q.options.map((o) => {
                              const rank = (a.ranking ?? []).indexOf(o.id);
                              return (
                                <button key={o.id} type="button" disabled={rank >= 0} aria-label={rank >= 0 ? `${o.text}, ranked ${rank + 1}` : `Rank ${o.text} next`} className={choice(rank >= 0)} onClick={() => set(q.id, { ranking: [...(a.ranking ?? []), o.id] })}>
                                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm font-bold ${rank >= 0 ? 'bg-teal-700 text-white' : 'border-2 border-stone-400'}`}>{rank >= 0 ? rank + 1 : ''}</span>
                                  {o.text}
                                </button>
                              );
                            })}
                          </div>
                          {(a.ranking?.length ?? 0) > 0 && (
                            <button type="button" onClick={() => set(q.id, { ranking: [] })} className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-teal-800"><RotateCcw size={15} /> Start ranking again</button>
                          )}
                        </div>
                      )}
                    </fieldset>
                  );
                })}
                {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>}
                <button type="submit" disabled={busy} className="flex min-h-14 w-full items-center justify-center rounded-2xl bg-brand-500 text-lg font-semibold text-cocoa hover:bg-brand-600 disabled:opacity-60">
                  {busy ? 'Sending…' : 'Submit answers'}
                </button>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
