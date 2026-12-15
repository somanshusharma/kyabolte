import { Award, Bell, Bookmark, Check, Download, LayoutDashboard, LogOut, Pencil, Target, Trash2, Trophy, Zap } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { useAuth } from '../lib/auth';
import { fetchHistory } from '../lib/data';
import { deleteMyAccount, downloadMyData, fetchMyPoints, updateDisplayName } from '../lib/play';
import { friendlyError } from '../lib/util';
import type { MyPoints, Poll } from '../types';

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

function NameForm({ current }: { current: string }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(current);
  const [saved, setSaved] = useState(current);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className="mt-1 flex items-center gap-1.5 text-sm font-medium text-brand-300 hover:text-cocoa">
        <Pencil size={14} /> {saved ? 'Change display name' : 'Choose a display name'}
      </button>
    );
  return (
    <form
      className="mt-3 flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
          await updateDisplayName(name.trim());
          setSaved(name.trim());
          setEditing(false);
        } catch (err) {
          setError(friendlyError(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <input className={input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Display name or nickname" aria-label="Display name" />
      <p className="text-xs text-ink-300">Shown on leaderboards and winner lists. Leave empty to appear as an automatic nickname. Avoid your full name if you prefer privacy.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold hover:bg-brand-600 disabled:opacity-60">
          Save
        </button>
        <button type="button" onClick={() => setEditing(false)} className="rounded-xl bg-ink-700 px-4 py-2.5 text-sm font-semibold hover:bg-ink-600">
          Cancel
        </button>
      </div>
    </form>
  );
}

function Stats({ points, member }: { points: MyPoints; member: boolean }) {
  const cell = 'rounded-2xl border border-ink-600 bg-white px-3 py-3 text-center';
  return (
    <section className="mt-6">
      <div className="grid grid-cols-3 gap-2">
        <div className={cell}>
          <p className="font-display text-2xl font-extrabold tabular-nums">{points.points}</p>
          <p className="text-xs text-ink-300">points</p>
        </div>
        <div className={cell}>
          <p className="font-display text-2xl font-extrabold tabular-nums">{points.correct}</p>
          <p className="text-xs text-ink-300">correct calls</p>
        </div>
        <div className={cell}>
          <p className="font-display text-2xl font-extrabold tabular-nums">{points.pending}</p>
          <p className="text-xs text-ink-300">awaiting result</p>
        </div>
      </div>
      {points.badges.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {points.badges.map((b) => (
            <span key={b} className="flex items-center gap-1.5 rounded-full bg-[#FFC83D] px-3 py-1 text-xs font-bold text-cocoa">
              <Award size={13} /> {b}
            </span>
          ))}
        </div>
      )}
      {!member && points.points > 0 && (
        <p className="mt-3 text-xs text-ink-300">Create an account below to appear on the leaderboard and keep your points on other devices.</p>
      )}
      {points.challenges.length > 0 && (
        <>
          <h2 className="mt-6 font-display text-lg font-bold">Weekly challenges</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {points.challenges.map((c) => (
              <li key={c.id}>
                <Link to={`/challenge/${c.id}`} className="flex items-center justify-between rounded-2xl border border-ink-600 bg-white px-4 py-3 hover:border-brand-400">
                  <span className="font-medium">{c.title}</span>
                  <span className="text-sm font-semibold tabular-nums">
                    {c.won && <Trophy size={14} className="mr-1 inline text-brand-400" />}
                    {c.score}/20
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Privacy({ isAdmin, member }: { isAdmin: boolean; member: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="mt-10 border-t border-ink-600 pt-6">
      <h2 className="font-display text-lg font-bold">Your data</h2>
      <p className="mt-1 text-sm text-ink-300">
        {member
          ? 'Download everything stored for your account, or delete it.'
          : 'As a guest, your votes, saves and points are tied to this browser only. You can download or delete them.'}{' '}
        <Link to="/privacy" className="font-medium text-brand-300 hover:text-cocoa">
          Privacy policy
        </Link>
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => downloadMyData().catch((err) => setError(friendlyError(err)))}
          className="flex items-center gap-1.5 rounded-full bg-ink-700 px-3.5 py-2 text-sm font-medium hover:bg-ink-600"
        >
          <Download size={15} /> Download my data
        </button>
        {!isAdmin && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm('Delete your ' + (member ? 'account' : 'guest data') + ' and everything linked to it: votes, reasons, saves, predictions, points and challenge entries? This cannot be undone.')) return;
              setBusy(true);
              try {
                await deleteMyAccount();
                window.location.href = '/';
              } catch (err) {
                setError(friendlyError(err));
                setBusy(false);
              }
            }}
            className="flex items-center gap-1.5 rounded-full bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
          >
            <Trash2 size={15} /> {member ? 'Delete my account' : 'Delete my guest data'}
          </button>
        )}
      </div>
    </section>
  );
}

export function ProfilePage() {
  const { user, ready, logout } = useAuth();
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState('');
  const member = !!user && !user.isAnonymous;
  const [points, setPoints] = useState<MyPoints | null>(null);

  useEffect(() => {
    if (!ready) return;
    setHistory(null);
    setError('');
    fetchHistory()
      .then(setHistory)
      .catch((err) => setError(friendlyError(err)));
    fetchMyPoints().then(setPoints).catch(() => setPoints(null));
  }, [ready, user?.id]);

  const link = 'flex flex-col items-center gap-1 rounded-2xl border border-ink-600 bg-white px-2 py-3 text-xs font-semibold hover:border-brand-400';

  return (
    <Shell>
      <div className="h-full overflow-y-auto px-5 pb-24 pt-6 lg:pb-10">
        <div className="mx-auto max-w-xl">
          <h1 className="font-display text-2xl font-bold">{member ? user.name || 'Your profile' : 'Profile'}</h1>

          {ready && member && <NameForm current={user.name} />}

          <nav aria-label="Your activity" className="mt-5 grid grid-cols-5 gap-2">
            <Link to="/saved" className={link}><Bookmark size={19} /> Saved</Link>
            <Link to="/predict" className={link}><Target size={19} /> Predict</Link>
            <Link to="/leaderboard" className={link}><Trophy size={19} /> Ranks</Link>
            <Link to="/challenge" className={link}><Zap size={19} /> Challenge</Link>
            <Link to="/notifications" className={link}><Bell size={19} /> Alerts</Link>
          </nav>

          {points && <Stats points={points} member={member} />}

          {ready && member && (
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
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
              <Link to="/" className="font-medium text-brand-300 hover:text-cocoa">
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

          {ready && user && <Privacy isAdmin={user.role === 'admin'} member={member} />}
          <p className="mt-8 text-xs text-ink-300">
            <Link to="/terms" className="hover:text-cocoa">Terms</Link> · <Link to="/privacy" className="hover:text-cocoa">Privacy</Link>
          </p>
        </div>
      </div>
    </Shell>
  );
}
