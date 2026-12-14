import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { applySiteBackground, fetchSiteSettings } from './lib/data';
import { ExplorePage } from './pages/ExplorePage';
import { FeedPage } from './pages/FeedPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';

// The admin panel is loaded only for people who open it.
const AdminApp = lazy(() => import('./admin/AdminApp'));

function NotFound() {
  return (
    <div className="grid h-dvh place-items-center bg-ink-900 px-6 text-center text-cocoa">
      <div>
        <p className="font-display text-2xl font-bold">Page not found</p>
        <Link to="/" className="mt-4 inline-block rounded-2xl bg-brand-500 px-5 py-3 text-sm font-semibold hover:bg-brand-600">
          See where you stand
        </Link>
      </div>
    </div>
  );
}

export function App() {
  useEffect(() => {
    void fetchSiteSettings().then((s) => applySiteBackground(s.backgroundImageUrl, s.backgroundOpacity));
  }, []);

  return (
    <Routes>
      <Route path="/" element={<FeedPage />} />
      <Route path="/feed" element={<FeedPage />} />
      <Route path="/about" element={<HomePage />} />
      <Route path="/p/:slug" element={<FeedPage />} />
      <Route path="/explore" element={<ExplorePage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<div className="grid h-dvh place-items-center bg-slate-50 text-slate-500">Loading…</div>}>
            <AdminApp />
          </Suspense>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
