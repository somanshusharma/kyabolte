import {
  ArrowLeft,
  Briefcase,
  Building2,
  ExternalLink,
  FileText,
  Flame,
  Images,
  LayoutDashboard,
  ListChecks,
  MessageSquareQuote,
  MoreHorizontal,
  PlusCircle,
  Radio,
  Settings as SettingsIcon,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { brand } from '../brand';
import { BrandMark } from '../components/Shell';
import { useAuth } from '../lib/auth';
import { friendlyError } from '../lib/util';
import { AudiencePage } from './AudiencePage';
import { PovInsightsPage, PredictionsPage } from './EventInsightsPage';
import { LivePollDetail, LivePollsList } from './LivePage';
import { MediaLibraryPage } from './MediaLibrary';
import { OverviewPage } from './OverviewPage';
import { PlayAdminPage } from './PlayAdmin';
import { PollFormPage } from './PollForm';
import { RangeProvider } from './range';
import { ClientDetailPage, ClientsPage, ProjectPage, StudioPage, SurveyBuilderPage } from './research/StudioPages';
import { ReportPage, ReportsPage } from './research/ReportPages';
import { Analytics, Categories, ManagePolls, PollResults, SettingsPage } from './screens';
import { TestContentPage } from './TestContentPage';
import { TrendingPage } from './TrendingPage';
import { ErrorNote, ghost, input, label, primary } from './ui';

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
    <div className="grid min-h-dvh place-items-center bg-ink-900 px-5 py-10 text-cocoa">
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
      <p className="mt-1 text-base text-stone-600">Sign in to publish and manage polls.</p>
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
      <Link to="/" className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-cocoa">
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
      <p className="mt-2 text-base text-stone-600">
        <b>{email}</b> is signed in but is not an admin. Admin access is granted in the database, not from this screen.
      </p>
      <p className="mt-4 text-sm text-stone-600">The project owner can grant it by running this in the Supabase SQL editor:</p>
      <pre className="mt-2 overflow-x-auto rounded-xl bg-stone-900 p-3 text-xs leading-relaxed text-stone-100">
        {`update public.profiles set role = 'admin'\nwhere id = (select id from auth.users\n            where email = '${email ?? 'you@example.com'}');`}
      </pre>
      <p className="mt-2 text-sm text-stone-600">Then reload this page.</p>
      <div className="mt-6 flex gap-3">
        <button type="button" onClick={() => window.location.reload()} className={primary}>Reload</button>
        <button type="button" onClick={() => void logout()} className={ghost}>Sign out</button>
      </div>
    </Centered>
  );
}

type NavItem = { to: string; label: string; short: string; icon: typeof LayoutDashboard; end?: boolean; match?: string[] };

const nav: { group: string; items: NavItem[] }[] = [
  {
    group: 'Platform',
    items: [
      { to: '/admin', label: 'Overview', short: 'Overview', icon: LayoutDashboard, end: true },
      { to: '/admin/live', label: 'Live Analytics', short: 'Live', icon: Radio },
      { to: '/admin/polls', label: 'Poll Manager', short: 'Polls', icon: ListChecks, match: ['/admin/polls', '/admin/create', '/admin/categories', '/admin/analytics', '/admin/test-content'] },
      { to: '/admin/trending', label: 'Trending', short: 'Trending', icon: Flame },
      { to: '/admin/media', label: 'Media Library', short: 'Media', icon: Images },
    ],
  },
  {
    group: 'Audience',
    items: [
      { to: '/admin/audience', label: 'Audience Analytics', short: 'Audience', icon: Users },
      { to: '/admin/pov', label: 'POV Insights', short: 'POV', icon: MessageSquareQuote },
      { to: '/admin/predictions', label: 'Predictions & Leaderboard', short: 'Predictions', icon: Trophy },
      { to: '/admin/challenge', label: 'Challenge & Notifications', short: 'Challenge', icon: Zap },
    ],
  },
  {
    group: 'Business',
    items: [
      { to: '/admin/studio', label: 'Business Insights Studio', short: 'Studio', icon: Briefcase },
      { to: '/admin/clients', label: 'Clients & Research Projects', short: 'Clients', icon: Building2, match: ['/admin/clients', '/admin/projects'] },
      { to: '/admin/reports', label: 'Reports', short: 'Reports', icon: FileText },
    ],
  },
  { group: '', items: [{ to: '/admin/settings', label: 'Settings', short: 'Settings', icon: SettingsIcon }] },
];
const allItems = nav.flatMap((g) => g.items);

function isActive(item: NavItem, pathname: string) {
  if (item.end) return pathname === item.to || pathname === `${item.to}/`;
  return (item.match ?? [item.to]).some((m) => pathname === m || pathname.startsWith(`${m}/`));
}

function SideLink({ item, pathname, onClick }: { item: NavItem; pathname: string; onClick?: () => void }) {
  const active = isActive(item, pathname);
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-semibold ${active ? 'bg-ink-950 text-brand-700' : 'text-stone-700 hover:bg-stone-100'}`}
    >
      <Icon size={18} aria-hidden /> {item.label}
    </NavLink>
  );
}

function NavList({ pathname, onClick }: { pathname: string; onClick?: () => void }) {
  return (
    <nav className="flex flex-col gap-4" aria-label="Admin">
      {nav.map((g) => (
        <div key={g.group || 'end'} className="flex flex-col gap-0.5">
          {g.group && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500">{g.group}</p>}
          {g.items.map((item) => <SideLink key={item.to} item={item} pathname={pathname} onClick={onClick} />)}
        </div>
      ))}
    </nav>
  );
}

/** Poll Manager keeps the original poll screens, grouped under one tab bar. */
function PollTabs() {
  const { pathname } = useLocation();
  const tabs = [
    { to: '/admin/polls', label: 'All polls' },
    { to: '/admin/create', label: 'Create poll' },
    { to: '/admin/categories', label: 'Categories' },
    { to: '/admin/analytics', label: 'Engagement summary' },
    { to: '/admin/test-content', label: 'Test content' },
  ];
  return (
    <div className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0">
      {tabs.map((t) => (
        <Link key={t.to} to={t.to} className={`flex min-h-10 shrink-0 items-center rounded-lg px-3 text-sm font-semibold ${pathname === t.to ? 'bg-teal-700 text-white' : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'}`}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}
const withTabs = (el: ReactNode) => (
  <>
    <PollTabs />
    {el}
  </>
);

function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [more, setMore] = useState(false);
  // The poll form has its own action bar, so it gets the full screen.
  const inForm = pathname === '/admin/create' || pathname.endsWith('/edit');
  // Forms and lists read best narrow; dashboards use the width.
  // The poll form has a live preview beside it on wide screens, so it is not narrow.
  const narrow = !inForm && ['/admin/polls', '/admin/categories', '/admin/analytics', '/admin/test-content', '/admin/settings'].some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const mobile: NavItem[] = [allItems[0], allItems[1], allItems[2], { to: '/admin/create', label: 'Create Poll', short: 'Create', icon: PlusCircle }];

  useEffect(() => setMore(false), [pathname]);

  return (
    <div className="flex h-dvh bg-ink-900 text-cocoa print:block print:h-auto print:bg-white">
      <aside className="print:hidden hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-stone-200 bg-white p-4 md:flex">
        <div className="px-2"><BrandMark /></div>
        <p className="mt-1 px-3 text-xs font-semibold uppercase tracking-wider text-stone-500">Admin · Analytics Studio</p>
        <div className="mt-5"><NavList pathname={pathname} /></div>
        <a href="/" target="_blank" rel="noopener noreferrer" className="mt-auto flex min-h-10 items-center gap-2 rounded-xl px-3 pt-4 text-sm font-semibold text-stone-600 hover:bg-stone-100">
          <ExternalLink size={16} /> View site
        </a>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="print:hidden flex h-14 shrink-0 items-center justify-between border-b border-stone-200 bg-white px-4 md:hidden">
          {inForm ? (
            <Link to="/admin/polls" className="-ml-2 flex min-h-11 items-center gap-1.5 px-2 text-base font-semibold text-stone-700">
              <ArrowLeft size={20} /> Polls
            </Link>
          ) : (
            <BrandMark />
          )}
          <a href="/" target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-stone-600">
            <ExternalLink size={16} /> Site
          </a>
        </header>

        <main className={`min-h-0 flex-1 overflow-y-auto print:overflow-visible ${inForm ? '' : 'pb-24 md:pb-8'}`}>
          <div className={`mx-auto px-4 py-5 md:px-8 md:py-8 ${narrow ? 'max-w-3xl' : 'max-w-6xl'}`}>{children}</div>
        </main>

        {!inForm && (
          <nav aria-label="Admin shortcuts" className="print:hidden fixed inset-x-0 bottom-0 z-20 flex items-stretch border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
            {mobile.map((item) => {
              const create = item.to === '/admin/create';
              const Icon = item.icon;
              const active = !create && isActive(item, pathname);
              return (
                <Link key={item.to} to={item.to} aria-current={active ? 'page' : undefined} className={`flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${active ? 'text-brand-700' : 'text-stone-500'}`}>
                  {create ? <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-500 text-cocoa shadow-md"><Icon size={24} aria-label="Create poll" /></span> : <><Icon size={22} aria-hidden />{item.short}</>}
                </Link>
              );
            })}
            <button type="button" onClick={() => setMore(true)} aria-expanded={more} className={`flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${allItems.slice(3).some((i) => isActive(i, pathname)) ? 'text-brand-700' : 'text-stone-500'}`}>
              <MoreHorizontal size={22} aria-hidden /> More
            </button>
          </nav>
        )}

        {more && (
          <div className="fixed inset-0 z-30 md:hidden" role="dialog" aria-modal="true" aria-label="All admin sections">
            <button type="button" aria-label="Close" className="absolute inset-0 bg-cocoa/40" onClick={() => setMore(false)} />
            <div className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <p className="font-display text-lg font-bold">All sections</p>
                <button type="button" onClick={() => setMore(false)} className="grid h-11 w-11 place-items-center rounded-full hover:bg-stone-100" aria-label="Close"><X size={20} /></button>
              </div>
              <NavList pathname={pathname} onClick={() => setMore(false)} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AdminApp() {
  const { user, ready } = useAuth();
  useAdminManifest();

  if (!ready) return <div className="grid h-dvh place-items-center bg-ink-900 text-stone-500">Loading…</div>;
  if (!user || user.isAnonymous) return <SignIn />;
  // This only decides what to show. Every admin read and write is checked again by the database.
  if (user.role !== 'admin') return <NotAdmin email={user.email} />;

  return (
    <RangeProvider>
      <Layout>
        <Routes>
          <Route index element={<OverviewPage />} />
          <Route path="live" element={<LivePollsList />} />
          <Route path="live/:id" element={<LivePollDetail />} />
          <Route path="trending" element={<TrendingPage />} />
          <Route path="media" element={<MediaLibraryPage />} />
          <Route path="audience" element={<AudiencePage />} />
          <Route path="pov" element={<PovInsightsPage />} />
          <Route path="predictions" element={<PredictionsPage />} />
          <Route path="challenge" element={<PlayAdminPage />} />
          <Route path="create" element={<PollFormPage />} />
          <Route path="polls" element={withTabs(<ManagePolls />)} />
          <Route path="polls/:id/edit" element={<PollFormPage />} />
          <Route path="polls/:id/results" element={<PollResults />} />
          <Route path="categories" element={withTabs(<Categories />)} />
          <Route path="analytics" element={withTabs(<Analytics />)} />
          <Route path="test-content" element={withTabs(<TestContentPage />)} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="clients" element={<ClientsPage />} />
          <Route path="clients/:id" element={<ClientDetailPage />} />
          <Route path="projects/:id" element={<ProjectPage />} />
          <Route path="projects/:id/surveys/:surveyId" element={<SurveyBuilderPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/:id" element={<ReportPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </Layout>
    </RangeProvider>
  );
}
