import { Bell, Bookmark, Compass, Home, Info, LayoutDashboard, Target, Trophy, User as UserIcon, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { brand } from '../brand';
import { useAuth } from '../lib/auth';
import { useUnreadCount } from './NotificationBell';

export function BrandMark({ size = 'md', tone = 'dark', tagline = false }: { size?: 'md' | 'lg'; tone?: 'dark' | 'light'; tagline?: boolean }) {
  const box = size === 'lg' ? 'h-10 w-10 rounded-xl text-[22px]' : 'h-8 w-8 rounded-[10px] text-[18px]';
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={`${brand.name} home`}>
      <span className={`${box} relative grid place-items-center bg-gradient-to-br from-[#FF5A1F] to-[#FF9F1C] font-display font-extrabold leading-none text-[#0F1F1A]`}>
        K
        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#1DB954] ring-2 ring-forest" />
      </span>
      <span className="flex flex-col leading-none">
        <span className={`font-display font-bold tracking-tight ${tone === 'light' ? 'text-[#fff]' : 'text-cocoa'} ${size === 'lg' ? 'text-[22px]' : 'text-xl'}`}>
          {brand.wordmark[0]}
          <span className={tone === 'light' ? 'text-sun' : 'text-brand-400'}>{brand.wordmark[1]}</span>
        </span>
        {tagline && <span className={`mt-1 text-[11px] font-medium italic ${tone === 'light' ? 'text-[#fff]/85' : 'text-ink-300'}`}>{brand.tagline}</span>}
      </span>
    </Link>
  );
}

/** Desktop sidebar: everything. */
const nav = [
  { to: '/', label: 'Questions', icon: Home },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/predict', label: 'Predict', icon: Target },
  { to: '/challenge', label: 'Weekly challenge', icon: Zap },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/saved', label: 'Saved', icon: Bookmark },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/profile', label: 'Profile', icon: UserIcon },
  { to: '/about', label: 'About', icon: Info },
];

/** Phone bottom bar: the four places people go most. The rest are linked from Profile. */
const mobileNav = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/explore', label: 'Explore', icon: Compass },
  { to: '/predict', label: 'Predict', icon: Target },
  { to: '/profile', label: 'Profile', icon: UserIcon },
];

/** Feed stays "active" on shared poll URLs too. */
const feedActive = (path: string) => path === '/' || path.startsWith('/feed') || path.startsWith('/p/');

/**
 * Frame for the user-facing pages: a slim sidebar on desktop, a three-item
 * bottom bar on phones. `aside` is the optional right column on wide screens.
 */
export function Shell({ children, aside, immersive = false }: { children: ReactNode; aside?: ReactNode; immersive?: boolean }) {
  const { user } = useAuth();
  const path = window.location.pathname;
  const unread = useUnreadCount();

  return (
    <div className="site-bg flex h-dvh text-cocoa">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-ink-600 px-5 py-6 lg:flex">
        <BrandMark size="lg" />
        <p className="mt-3 text-sm leading-relaxed text-ink-300">{brand.supporting}</p>
        <nav className="mt-8 flex flex-col gap-1">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              end={to === '/'}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors ${
                  isActive || (to === '/' && feedActive(path)) ? 'bg-ink-700 text-cocoa' : 'text-ink-300 hover:bg-ink-700/60 hover:text-cocoa'
                }`
              }
            >
              <Icon size={19} />
              {label}
              {to === '/notifications' && unread > 0 && (
                <span className="ml-auto rounded-full bg-brand-500 px-1.5 text-xs font-bold text-cocoa">{unread > 9 ? '9+' : unread}</span>
              )}
            </NavLink>
          ))}
          {user?.role === 'admin' && !user.isAnonymous && (
            <NavLink
              to="/admin"
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-ink-300 hover:bg-ink-700/60 hover:text-cocoa"
            >
              <LayoutDashboard size={19} />
              Admin
            </NavLink>
          )}
        </nav>
        <p className="mt-auto text-xs leading-relaxed text-ink-300/80">{brand.disclaimer}</p>
        <p className="mt-2 text-xs text-ink-300/80">
          <Link to="/terms" className="hover:text-cocoa">Terms</Link> · <Link to="/privacy" className="hover:text-cocoa">Privacy</Link>
        </p>
      </aside>

      <main className="relative min-w-0 flex-1">{children}</main>

      {aside && <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-ink-600 px-5 py-6 xl:block">{aside}</aside>}

      <nav className={`fixed inset-x-0 bottom-0 z-30 flex h-[60px] items-stretch border-t pb-[env(safe-area-inset-bottom)] lg:hidden ${immersive ? 'border-[#fff]/10 bg-forest-deep' : 'border-ink-600 bg-ink-950/95 backdrop-blur'}`}>
        {mobileNav.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            end={to === '/'}
            to={to}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                isActive || (to === '/' && feedActive(path))
                  ? immersive ? 'text-[#fff]' : 'text-cocoa'
                  : immersive ? 'text-[#fff]/65' : 'text-ink-300'
              }`
            }
          >
            <Icon size={21} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
