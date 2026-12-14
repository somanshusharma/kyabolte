import { Check, LayoutDashboard, LogOut } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { useAuth } from '../lib/auth';
import { fetchHistory } from '../lib/data';
import { friendlyError } from '../lib/util';
import type { Poll } from '../types';

interface HistoryItem {
  votedAt: string;
  poll: Poll;
}

const input =
  'w-full rounded-xl border border-ink-600 bg-white px-4 py-3 text-[16px] text-cocoa placeholder:text-ink-300 focus:border-brand-400 focus:outline-none';

function AuthForm() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'register') {
        const result = await register(email, password, name);
        if (result === 'confirm-email') setNotice(`We sent a confirmation link to ${email}. Open it to finish creating your account.`);
      } else {
        await login(email, password);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-ink-600 bg-white p-5">
      <h2 className="font-display text-lg font-bold">{mode === 'register' ? 'Save your votes' : 'Welcome back'}</h2>
      <p className="mt-1 text-sm text-ink-300">
        {mode === 'register'
          ? 'Create a free account to keep your votes across devices. Votes from this device come with you.'
          : 'Sign in to see your votes on any device.'}
      </p>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        {mode === 'register' && (
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" aria-label="Name" maxLength={40} autoComplete="name" />
        )}
        <input className={input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" aria-label="Email" autoComplete="email" />
        <input
          className={input}
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === 'register' ? 'Password (8+ characters)' : 'Password'}
          aria-label="Password"
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm text-teal-700">
            {notice}
          </p>
        )}
        <button type="submit" disabled={busy} className="rounded-xl bg-brand-500 px-4 py-3 text-[15px] font-semibold text-cocoa hover:bg-brand-600 disabled:opacity-60">
          {busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'register' ? 'login' : 'register');
          setError('');
          setNotice('');
        }}
        className="mt-3 text-sm font-medium text-brand-300 hover:text-cocoa"
      >
        {mode === 'register' ? 'Already have an account? Sign in' : 'New here? Create an account'}
      </button>
    </section>
  );
}

export function ProfilePage() {
  const { user, ready, logout } = useAuth();
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState('');
  const member = !!user && !user.isAnonymous;

  useEffect(() => {
    if (!ready) return;
    setHistory(null);
    setError('');
    fetchHistory()
      .then(setHistory)
      .catch((err) => setError(friendlyError(err)));
  }, [ready, user?.id]);

  return (
    <Shell>
      <div className="h-full overflow-y-auto px-5 pb-24 pt-6 lg:pb-10">
        <div className="mx-auto max-w-xl">
          <h1 className="font-display text-2xl font-bold">{member ? user.name || 'Your profile' : 'Profile'}</h1>

          {ready && member && (
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <span className="text-sm text-ink-300">{user.email}</span>
              {user.role === 'admin' && (
                <Link to="/admin" className="flex items-center gap-1.5 rounded-full bg-ink-700 px-3 py-1.5 text-sm font-medium hover:bg-ink-600">
                  <LayoutDashboard size={15} /> Admin
                </Link>
              )}
              <button type="button" onClick={() => logout().catch((err) => setError(friendlyError(err)))} className="flex items-center gap-1.5 rounded-full bg-ink-700 px-3 py-1.5 text-sm font-medium hover:bg-ink-600">
                <LogOut size={15} /> Sign out
              </button>
            </div>
          )}

          {ready && !member && (
            <div className="mt-4">
              <AuthForm />
            </div>
          )}

          <h2 className="mt-8 font-display text-lg font-bold">{member ? 'Your votes' : 'Your votes on this device'}</h2>
          {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
          {!error && !history && <p className="mt-3 text-sm text-ink-300">Loading…</p>}
          {history && history.length === 0 && (
            <p className="mt-3 text-sm text-ink-300">
              You haven't voted yet.{' '}
              <Link to="/feed" className="font-medium text-brand-300 hover:text-cocoa">
                Find a question
              </Link>
            </p>
          )}
          {history && history.length > 0 && (
            <ul className="mt-3 flex flex-col gap-2">
              {history.map(({ poll, votedAt }) => {
                const answer = poll.options.find((o) => o.id === poll.myVote)?.label;
                const pct = poll.results?.myPct;
                return (
                  <li key={poll.id}>
                    <a href={`/p/${poll.slug}`} className="block rounded-2xl border border-ink-600 bg-white px-4 py-3.5 hover:border-brand-400">
                      <p className="font-medium leading-snug">{poll.question}</p>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-teal-700">
                        <Check size={15} /> {answer}
                      </p>
                      <p className="mt-1 text-xs text-ink-300">
                        {pct != null ? `${pct}% of participating users chose the same` : 'Results not revealed yet'} ·{' '}
                        {new Date(votedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                      </p>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Shell>
  );
}
