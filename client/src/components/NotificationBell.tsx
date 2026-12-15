import { Bell } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { fetchNotifications } from '../lib/play';

/** Unread notifications for the current session, refreshed every two minutes while visible. */
export function useUnreadCount() {
  const { user, ready } = useAuth();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!ready || !user) {
      setUnread(0);
      return;
    }
    let alive = true;
    const load = () => fetchNotifications().then((r) => alive && setUnread(r.unread), () => {});
    load();
    const timer = window.setInterval(() => document.visibilityState === 'visible' && load(), 120000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [ready, user?.id]);
  return unread;
}

export function NotificationBell({ className, unread }: { className: string; unread: number }) {
  return (
    <Link to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className={`relative ${className}`}>
      <Bell size={20} />
      {unread > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-cocoa">
          {unread > 9 ? '9+' : unread}
        </span>
      )}
    </Link>
  );
}
