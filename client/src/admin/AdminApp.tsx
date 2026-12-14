import { ArrowLeft, BarChart3, ExternalLink, FolderOpen, LayoutDashboard, ListChecks, PlusCircle, Settings as SettingsIcon } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { brand } from '../brand';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/util';
import { PollFormPage } from './PollForm';
import { Analytics, Categories, Dashboard, ManagePolls, PollResults, SettingsPage } from './screens';
import { ErrorNote, ghost, input, label, primary } from './ui';

/** While the admin is open, "Add to Home Screen" installs the admin panel, not the public site. */
function useAdminManifest() {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previous = { href: link?.getAttribute('href') ?? '', theme: theme?.content ?? '', title: document.title };
    link?.setAttribute('href', '/admin.webmanifest');
    if (theme) theme.content = '#ffffff';
    document.title = `${brand.name} Admin`;
    return () => {
      link?.setAttribute('href', previous.href);
      if (theme) theme.content = previous.theme;
      document.title = previous.title;
    };
  }, []);
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-slate-50 px-5 py-10 text-slate-900">
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}

function SignIn() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(email, password);
    } catch (err) {
      setError(/invalid login/i.test((err as Error).message) ? 'Incorrect email or password.' : friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Centered>
      <h1 className="text-2xl font-bold">{brand.name} Admin</h1>
      <p className="mt-1 text-base text-slate-600">Sign in to publish and manage polls.</p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
        <div>
          <label className={label} htmlFor="admin-email">Email</label>
          <input id="admin-email" className={input} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className={label} htmlFor="admin-password">Password</label>
          <input id="admin-password" className={input} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <ErrorNote>{error}</ErrorNote>
        <button type="submit" disabled={busy} className={primary}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <Link to="/" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft size={16} /> Back to the site
      </Link>
    </Centered>
  );
}

function NotAdmin({ email }: { email: string | null }) {
  const { logout } = useAuth();
  return (
    <Centered>
      <h1 className="text-2xl font-bold">No admin access</h1>
      <p className="mt-2 text-base text-slate-600">
        <b>{email}</b> is signed in but is not an admin. Admin access is granted in the database, not from this screen.
      </p>
      <p className="mt-4 text-sm text-slate-600">The project owner can grant it by running this in the Supabase SQL editor:</p>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">
        {`update public.profiles set role = 'admin'\nwhere id = (select id from auth.users\n            where email = '${email ?? 'you@example.com'}');`}
      </pre>
      <p className="mt-2 text-sm text-slate-600">Then reload this page.</p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={() => window.location.reload()} className={primary}>Reload</button>
        <button type="button" onClick={() => void logout()} className={ghost}>Sign out</button>
      </div>
    </Centered>
  );
}

const nav = [
  { to: '/admin', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/admin/create', label: 'Create Poll', short: 'Create', icon: PlusCircle },
  { to: '/admin/polls', label: 'Manage Polls', short: 'Polls', icon: ListChecks },
  { to: '/admin/categories', label: 'Categories', short: 'Categories', icon: FolderOpen },
  { to: '/admin/analytics', label: 'Analytics', short: 'Stats', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', short: 'Settings', icon: SettingsIcon },
];
// The phone bar keeps five; Categories is one tap away inside Settings.
const mobileNav = [nav[0], nav[2], nav[1], nav[4], nav[5]];

function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // The poll form has its own action bar, so it gets the full screen.
  const inForm = pathname === '/admin/create' || pathname.endsWith('/edit');

  return (
    <div className="flex h-dvh bg-slate-50 text-slate-900">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white p-4 md:flex">
        <p className="px-3 text-lg font-bold">{brand.name} <span className="font-medium text-slate-500">Admin</span></p>
        <nav className="mt-5 flex flex-col gap-1" aria-label="Admin">
          {nav.map(({ to, label: text, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold ${isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'}`}>
              <Icon size={19} /> {text}
            </NavLink>
          ))}
        </nav>
        <a href="/" target="_blank" rel="noopener noreferrer" className="mt-auto flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100">
          <ExternalLink size={16} /> View site
        </a>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 md:hidden">
          {inForm ? (
            <Link to="/admin/polls" className="-ml-2 flex min-h-11 items-center gap-1.5 px-2 text-base font-semibold text-slate-700">
              <ArrowLeft size={20} /> Polls
            </Link>
          ) : (
            <p className="text-lg font-bold">{brand.name} <span className="font-medium text-slate-500">Admin</span></p>
          )}
          <a href="/" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-slate-600">
            <ExternalLink size={16} /> Site
          </a>
        </header>

        <main className={`min-h-0 flex-1 overflow-y-auto ${inForm ? '' : 'pb-24 md:pb-8'}`}>
          <div className="mx-auto max-w-3xl px-4 py-5 md:px-8 md:py-8">{children}</div>
        </main>

        {!inForm && (
          <nav aria-label="Admin" className="fixed inset-x-0 bottom-0 z-20 flex items-stretch border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
            {mobileNav.map(({ to, short, icon: Icon, end }) => {
              const create = to === '/admin/create';
              return (
                <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${create ? 'text-blue-700' : isActive ? 'text-blue-700' : 'text-slate-500'}`}>
                  {create ? (
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-blue-600 text-white shadow-md"><Icon size={24} /></span>
                  ) : (
                    <><Icon size={22} />{short}</>
                  )}
                </NavLink>
              );
            })}
          </nav>
        )}
      </div>
    </div>
  );
}

export default function AdminApp() {
  const { user, ready } = useAuth();
  useAdminManifest();

  if (!ready) return <div className="grid h-dvh place-items-center bg-slate-50 text-slate-500">Loading…</div>;
  if (!user || user.isAnonymous) return <SignIn />;
  // This only decides what to show. Every admin read and write is checked again by the database.
  if (user.role !== 'admin') return <NotAdmin email={user.email} />;

  return (
    <Layout>
      <Routes>
        <Route index element={<Dashboard />} />
        <Route path="create" element={<PollFormPage />} />
        <Route path="polls" element={<ManagePolls />} />
        <Route path="polls/:id/edit" element={<PollFormPage />} />
        <Route path="polls/:id/results" element={<PollResults />} />
        <Route path="categories" element={<Categories />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Layout>
  );
}
