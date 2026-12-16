import { lazy, Suspense, useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { applySiteBackground, fetchSiteSettings } from './lib/data';
import { ExplorePage } from './pages/ExplorePage';
import { FeedPage } from './pages/FeedPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';

// The admin panel is loaded only for people who open it.
const AdminApp = lazy(() => import('./admin/AdminApp'));
// Research pages (sponsored surveys, shared reports, client portal) also load on demand.
const SurveyPage = lazy(() => import('./pages/SurveyPage').then((m) => ({ default: m.SurveyPage })));
const SharedReportPage = lazy(() => import('./pages/ResearchPages').then((m) => ({ default: m.SharedReportPage })));
const ClientPortal = lazy(() => import('./pages/ResearchPages').then((m) => ({ default: m.ClientPortal })));
// Predictions, the weekly challenge and the smaller pages load on demand too.
const SavedPage = lazy(() => import('./pages/PlayPages').then((m) => ({ default: m.SavedPage })));
const NotificationsPage = lazy(() => import('./pages/PlayPages').then((m) => ({ default: m.NotificationsPage })));
const TermsPage = lazy(() => import('./pages/PlayPages').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('./pages/PlayPages').then((m) => ({ default: m.PrivacyPage })));
const PredictListPage = lazy(() => import('./pages/PredictPages').then((m) => ({ default: m.PredictListPage })));
const PredictDetailPage = lazy(() => import('./pages/PredictPages').then((m) => ({ default: m.PredictDetailPage })));
const LeaderboardPage = lazy(() => import('./pages/PredictPages').then((m) => ({ default: m.LeaderboardPage })));
const ChallengeListPage = lazy(() => import('./pages/ChallengePages').then((m) => ({ default: m.ChallengeListPage })));
const ChallengeDetailPage = lazy(() => import('./pages/ChallengePages').then((m) => ({ default: m.ChallengeDetailPage })));
const pageFallback = <div className="grid h-dvh place-items-center bg-ink-900 text-stone-500">Loading…</div>;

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

/** The admin panel and the research pages keep the light theme; everything else is green. */
const lightTheme = (path: string) => /^\/(admin|r|reports|client)(\/|$)/.test(path);

export function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    void fetchSiteSettings().then((s) => applySiteBackground(s.backgroundImageUrl, s.backgroundOpacity));
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('theme-green', !lightTheme(pathname));
  }, [pathname]);

  return (
    <Routes>
      <Route path="/" element={<FeedPage />} />
      <Route path="/feed" element={<FeedPage />} />
      <Route path="/about" element={<HomePage />} />
      <Route path="/p/:slug" element={<FeedPage />} />
      <Route path="/explore" element={<ExplorePage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/saved" element={<Suspense fallback={pageFallback}><SavedPage /></Suspense>} />
      <Route path="/notifications" element={<Suspense fallback={pageFallback}><NotificationsPage /></Suspense>} />
      <Route path="/predict" element={<Suspense fallback={pageFallback}><PredictListPage /></Suspense>} />
      <Route path="/predict/:slug" element={<Suspense fallback={pageFallback}><PredictDetailPage /></Suspense>} />
      <Route path="/leaderboard" element={<Suspense fallback={pageFallback}><LeaderboardPage /></Suspense>} />
      <Route path="/challenge" element={<Suspense fallback={pageFallback}><ChallengeListPage /></Suspense>} />
      <Route path="/challenge/:id" element={<Suspense fallback={pageFallback}><ChallengeDetailPage /></Suspense>} />
      <Route path="/terms" element={<Suspense fallback={pageFallback}><TermsPage /></Suspense>} />
      <Route path="/privacy" element={<Suspense fallback={pageFallback}><PrivacyPage /></Suspense>} />
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={pageFallback}>
            <AdminApp />
          </Suspense>
        }
      />
      <Route path="/r/:slug" element={<Suspense fallback={pageFallback}><SurveyPage /></Suspense>} />
      <Route path="/reports/:token" element={<Suspense fallback={pageFallback}><SharedReportPage /></Suspense>} />
      <Route path="/client/*" element={<Suspense fallback={pageFallback}><ClientPortal /></Suspense>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
