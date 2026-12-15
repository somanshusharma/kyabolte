import { Check, ChevronLeft, ChevronRight, Clock, Gift, Trophy, X, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { fetchChallenge, fetchChallengeRankings, fetchChallenges, submitChallenge } from '../lib/play';
import { formatDateTime, friendlyError } from '../lib/util';
import type { Challenge } from '../types';
import { Page } from './PlayPages';

function stateText(c: Challenge) {
  switch (c.state) {
    case 'upcoming':
      return `Opens ${formatDateTime(c.opensAt)}`;
    case 'open':
      return `Open until ${formatDateTime(c.closesAt)}`;
    case 'closed':
      return 'Closed · results coming soon';
    default:
      return 'Results announced';
  }
}

export function ChallengeListPage() {
  const [items, setItems] = useState<Challenge[] | null>(null);
  const [error, setError] = useState('');
  const { user, ready } = useAuth();

  useEffect(() => {
    if (!ready) return;
    fetchChallenges()
      .then(setItems)
      .catch((err) => setError(friendlyError(err)));
  }, [ready, user?.id]);

  return (
    <Page title="Weekly challenge" intro="20 questions a week. Free to play: no entry fee, ever.">
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      {!items && !error && <p className="mt-4 text-sm text-ink-300">Loading…</p>}
      {items && items.length === 0 && <p className="mt-4 text-sm text-ink-300">No challenge is scheduled yet. Check back soon.</p>}
      {items && items.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {items.map((c) => (
            <li key={c.id}>
              <Link to={`/challenge/${c.id}`} className={`block rounded-2xl border bg-white px-4 py-3.5 hover:border-brand-400 ${c.state === 'open' ? 'border-brand-400' : 'border-ink-600'}`}>
                <p className="flex items-center gap-1.5 text-xs text-ink-300">
                  <Clock size={12} /> {stateText(c)}
                </p>
                <p className="mt-1 font-display text-lg font-bold">{c.title}</p>
                <p className="mt-0.5 text-xs text-ink-300">
                  {c.participants} {c.participants === 1 ? 'player' : 'players'}
                  {c.myScore != null && ` · you scored ${c.myScore}/20`}
                  {c.prize && ' · prize confirmed'}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

const draftKey = (id: string) => `kb_challenge_${id}`;

export function ChallengeDetailPage() {
  const { id = '' } = useParams();
  const { user, ready } = useAuth();
  const [c, setC] = useState<Challenge | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(draftKey(id)) ?? '{}');
    } catch {
      return {};
    }
  });
  const [busy, setBusy] = useState(false);
  const [ranks, setRanks] = useState<Awaited<ReturnType<typeof fetchChallengeRankings>> | null>(null);

  useEffect(() => {
    if (!ready) return;
    fetchChallenge(id)
      .then(setC)
      .catch((err) => {
        setError(friendlyError(err));
        setC(null);
      });
  }, [id, ready, user?.id]);

  useEffect(() => {
    if (c && (c.myScore != null || c.state === 'closed' || c.state === 'results')) fetchChallengeRankings(c.id).then(setRanks, () => {});
  }, [c]);

  useEffect(() => {
    try {
      sessionStorage.setItem(draftKey(id), JSON.stringify(answers));
    } catch {
      // ignore
    }
  }, [answers, id]);

  async function submit() {
    if (!c || busy) return;
    setBusy(true);
    setError('');
    try {
      const done = await submitChallenge(c.id, answers);
      setC(done);
      setPlaying(false);
      sessionStorage.removeItem(draftKey(id));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  if (c === undefined) return <Page title="Weekly challenge" back={{ to: '/challenge', label: 'Challenges' }}><p className="mt-4 text-sm text-ink-300">Loading…</p></Page>;
  if (!c)
    return (
      <Page title="Challenge not found" back={{ to: '/challenge', label: 'Challenges' }}>
        <p className="mt-4 text-sm text-ink-300">{error || 'This challenge is not available.'}</p>
      </Page>
    );

  const questions = c.questions ?? [];
  const answered = questions.filter((q) => answers[q.id]).length;
  const member = !!user && !user.isAnonymous;

  // ---- playing: one question at a time
  if (playing && c.state === 'open' && c.myScore == null && questions.length === 20) {
    const q = questions[step];
    const last = step === questions.length - 1;
    return (
      <Page title={c.title} back={{ to: `/challenge/${c.id}`, label: 'Rules' }}>
        <div className="mt-4 flex items-center justify-between text-sm font-semibold">
          <span>
            Question {step + 1} of 20
          </span>
          <span className="text-ink-300">{answered}/20 answered</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuemin={0} aria-valuemax={20} aria-valuenow={answered}>
          <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${(answered / 20) * 100}%` }} />
        </div>

        <h2 className="mt-6 font-display text-xl font-bold leading-snug">{q.question}</h2>
        <div className="mt-4 flex flex-col gap-2">
          {q.options.map((o) => {
            const on = answers[q.id] === o.id;
            return (
              <button
                key={o.id}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setAnswers((a) => ({ ...a, [q.id]: o.id }));
                  if (!last) window.setTimeout(() => setStep((s) => Math.min(s + 1, 19)), 180);
                }}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left font-semibold ${on ? 'border-teal-700 bg-[#E3F7F3]' : 'border-ink-600 bg-white hover:border-brand-400'}`}
              >
                <span className={`grid h-5 w-5 place-items-center rounded-full border-2 ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-cocoa/50'}`}>
                  {on && <Check size={12} strokeWidth={3.5} />}
                </span>
                {o.text}
              </button>
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-between gap-2">
          <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)} className="flex items-center gap-1 rounded-xl bg-ink-700 px-4 py-2.5 text-sm font-semibold hover:bg-ink-600 disabled:opacity-40">
            <ChevronLeft size={16} /> Back
          </button>
          {!last ? (
            <button type="button" onClick={() => setStep(step + 1)} className="flex items-center gap-1 rounded-xl bg-ink-700 px-4 py-2.5 text-sm font-semibold hover:bg-ink-600">
              Next <ChevronRight size={16} />
            </button>
          ) : (
            <button
              type="button"
              disabled={answered < 20 || busy}
              onClick={() => window.confirm('Submit your 20 answers? You cannot change them afterwards.') && submit()}
              className="rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold hover:bg-brand-600 disabled:opacity-50"
            >
              {busy ? 'Submitting…' : 'Submit answers'}
            </button>
          )}
        </div>
        {last && answered < 20 && (
          <p className="mt-3 text-sm text-ink-300">
            Answer every question to submit. Unanswered:{' '}
            {questions
              .map((x, i) => (answers[x.id] ? null : i))
              .filter((i): i is number => i !== null)
              .map((i) => (
                <button key={i} type="button" onClick={() => setStep(i)} className="mx-0.5 font-semibold text-brand-300 underline">
                  {i + 1}
                </button>
              ))}
          </p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-1.5" aria-label="Jump to question">
          {questions.map((x, i) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setStep(i)}
              aria-label={`Question ${i + 1}${answers[x.id] ? ', answered' : ''}`}
              className={`h-8 w-8 rounded-lg text-xs font-bold ${i === step ? 'bg-cocoa text-ink-900' : answers[x.id] ? 'bg-[#A7E8DF]' : 'bg-ink-700'}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </Page>
    );
  }

  // ---- overview: rules, prize, your score, results
  return (
    <Page title={c.title} back={{ to: '/challenge', label: 'Challenges' }} intro={c.intro}>
      <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-300">
        <Clock size={15} /> {stateText(c)} · {c.participants} {c.participants === 1 ? 'player' : 'players'}
      </p>

      {c.myScore != null && (
        <section className="mt-4 rounded-2xl bg-cocoa p-5 text-center text-ink-900">
          <p className="text-sm">Your score</p>
          <p className="font-display text-5xl font-extrabold tabular-nums">{c.myScore}/20</p>
          {c.state !== 'results' && <p className="mt-2 text-sm opacity-80">Correct answers are revealed when results are announced.</p>}
          {ranks?.me && <p className="mt-1 text-sm">Current rank: #{ranks.me.rank}</p>}
          {!member && <p className="mt-2 text-xs opacity-80">Guests are not ranked and cannot win. Create an account on your profile before your next challenge.</p>}
        </section>
      )}

      {c.state === 'open' && c.myScore == null && questions.length === 20 && (
        <button type="button" onClick={() => setPlaying(true)} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-4 py-3.5 font-bold hover:bg-brand-600">
          <Zap size={18} /> {answered > 0 ? `Continue (${answered}/20 answered)` : 'Start the challenge'}
        </button>
      )}
      {c.state === 'open' && c.myScore == null && !member && (
        <p className="mt-2 text-xs text-ink-300">You can play as a guest, but only accounts appear in rankings and can win.</p>
      )}

      {c.state === 'results' && c.winners && (
        <section className="mt-5 rounded-2xl border border-ink-600 bg-white p-4">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Trophy size={18} className="text-brand-400" /> Winners
          </h2>
          {c.winners.length === 0 ? (
            <p className="mt-1 text-sm text-ink-300">No winners were named for this challenge.</p>
          ) : (
            <ol className="mt-2 flex flex-col gap-1 text-sm">
              {c.winners.map((w) => (
                <li key={w.place} className={w.isMe ? 'font-bold text-brand-400' : ''}>
                  #{w.place} {w.name}
                  {w.isMe && ' (you!)'}
                </li>
              ))}
            </ol>
          )}
          {c.winnersNote && <p className="mt-2 text-sm leading-relaxed">{c.winnersNote}</p>}
        </section>
      )}

      {c.prize ? (
        <section className="mt-5 rounded-2xl border border-[#FFC83D] bg-[#FFF8E1] p-4 text-sm">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Gift size={18} /> Prize{c.prize.title ? `: ${c.prize.title}` : ''}
          </h2>
          {c.prize.details && <p className="mt-1 leading-relaxed">{c.prize.details}</p>}
          {c.prize.terms && (
            <details className="mt-2">
              <summary className="cursor-pointer font-medium">Prize terms</summary>
              <p className="mt-1 whitespace-pre-line leading-relaxed text-ink-300">{c.prize.terms}</p>
            </details>
          )}
        </section>
      ) : (
        <p className="mt-5 text-sm text-ink-300">No prize has been announced for this challenge. Play for the score and your rank.</p>
      )}

      <section className="mt-5 rounded-2xl border border-ink-600 bg-white p-4 text-sm leading-relaxed">
        <h2 className="font-display text-lg font-bold">Rules</h2>
        <ul className="mt-1 list-disc pl-5">
          <li>20 questions. Answer all of them, then submit once. Answers cannot be changed after submitting.</li>
          <li>Free to play. There is no entry fee or payment of any kind.</li>
          <li>Rankings: highest score first; for equal scores, whoever submitted earlier ranks higher. Only accounts are ranked.</li>
        </ul>
        {c.scoringRules && <p className="mt-2"><strong>Scoring:</strong> {c.scoringRules}</p>}
        {c.eligibility && <p className="mt-2"><strong>Who can win:</strong> {c.eligibility}</p>}
        {c.winnerMethod && <p className="mt-2"><strong>How winners are chosen:</strong> {c.winnerMethod}</p>}
      </section>

      {ranks && ranks.rows.length > 0 && (
        <section className="mt-5">
          <h2 className="font-display text-lg font-bold">Rankings</h2>
          <ol className="mt-2 overflow-hidden rounded-2xl border border-ink-600 bg-white text-sm">
            {ranks.rows.map((r) => (
              <li key={`${r.rank}-${r.name}`} className={`flex justify-between border-b border-ink-600 px-4 py-2.5 last:border-0 ${r.isMe ? 'bg-[#FFF1E8] font-semibold' : ''}`}>
                <span>
                  #{r.rank} {r.name}
                </span>
                <span className="tabular-nums">{r.score}/20</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {c.state === 'results' && questions.length > 0 && (
        <section className="mt-6">
          <h2 className="font-display text-lg font-bold">Answers</h2>
          <ol className="mt-2 flex flex-col gap-2">
            {questions.map((q) => {
              const right = q.myOptionId === q.correctOptionId;
              return (
                <li key={q.id} className="rounded-2xl border border-ink-600 bg-white p-3.5 text-sm">
                  <p className="font-semibold">
                    {q.position}. {q.question}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5">
                    {q.myOptionId ? right ? <Check size={15} className="text-teal-700" /> : <X size={15} className="text-red-700" /> : null}
                    Correct: {q.options.find((o) => o.id === q.correctOptionId)?.text}
                    {q.myOptionId && !right && <span className="text-ink-300"> · you said {q.options.find((o) => o.id === q.myOptionId)?.text}</span>}
                  </p>
                  {q.explanation && <p className="mt-1 text-ink-300">{q.explanation}</p>}
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </Page>
  );
}
