import { Bell, BookmarkX, Gift, Info, Megaphone, Target, Trophy, Zap } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { useAuth } from '../lib/auth';
import { fetchNotifications, fetchSavedPolls, markNotificationsRead, setSaved } from '../lib/play';
import { formatDateTime, friendlyError } from '../lib/util';
import type { AppNotification, Poll } from '../types';
import { PollRow } from './ExplorePage';

/** Standard frame for the simple public pages. */
export function Page({ title, intro, children, back }: { title: string; intro?: ReactNode; children: ReactNode; back?: { to: string; label: string } }) {
  return (
    <Shell>
      <div className="h-full overflow-y-auto px-5 pb-24 pt-6 lg:pb-10">
        <div className="mx-auto max-w-xl">
          {back && (
            <Link to={back.to} className="text-sm font-medium text-brand-300 hover:text-cocoa">
              ← {back.label}
            </Link>
          )}
          <h1 className={`font-display text-2xl font-bold ${back ? 'mt-2' : ''}`}>{title}</h1>
          {intro && <div className="mt-1.5 text-sm leading-relaxed text-ink-300">{intro}</div>}
          {children}
        </div>
      </div>
    </Shell>
  );
}

// ------------------------------------------------------------------ saved

export function SavedPage() {
  const { user, ready } = useAuth();
  const [items, setItems] = useState<{ savedAt: string; poll: Poll }[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!ready) return;
    fetchSavedPolls()
      .then(setItems)
      .catch((err) => setError(friendlyError(err)));
  }, [ready, user?.id]);

  async function remove(id: string) {
    try {
      await setSaved(id, false);
      setItems((prev) => prev?.filter((i) => i.poll.id !== id) ?? null);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <Page
      title="Saved questions"
      intro={
        user && !user.isAnonymous
          ? 'Saved to your account, on every device you sign in to.'
          : 'Saved in this browser only. Create an account on your profile to keep them on other devices.'
      }
    >
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      {!items && !error && <p className="mt-4 text-sm text-ink-300">Loading…</p>}
      {items && items.length === 0 && (
        <p className="mt-4 text-sm text-ink-300">
          Nothing saved yet. Tap the bookmark on any question to keep it here.{' '}
          <Link to="/" className="font-medium text-brand-300 hover:text-cocoa">
            Browse questions
          </Link>
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {items.map(({ poll }) => (
            <div key={poll.id} className="relative">
              <PollRow p={poll} />
              <button
                type="button"
                onClick={() => remove(poll.id)}
                aria-label={`Remove "${poll.question}" from saved`}
                className="absolute right-2 top-2 rounded-full p-2 text-ink-300 hover:bg-ink-700 hover:text-cocoa"
              >
                <BookmarkX size={17} />
              </button>
            </div>
          ))}
        </ul>
      )}
    </Page>
  );
}

// ---------------------------------------------------------- notifications

const kindIcon: Record<AppNotification['kind'], typeof Bell> = {
  prediction: Target,
  challenge: Zap,
  leaderboard: Trophy,
  gift: Gift,
  update: Megaphone,
};

type PushState = 'unsupported' | 'default' | 'granted' | 'denied';

export function NotificationsPage() {
  const { user, ready } = useAuth();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState('');
  const [push, setPush] = useState<PushState>(() => ('Notification' in window ? (Notification.permission as PushState) : 'unsupported'));

  useEffect(() => {
    if (!ready) return;
    fetchNotifications()
      .then((r) => {
        setItems(r.items);
        if (r.unread > 0) void markNotificationsRead().catch(() => {});
      })
      .catch((err) => setError(friendlyError(err)));
  }, [ready, user?.id]);

  return (
    <Page title="Notifications" intro="Prediction results, challenge winners and updates from KyaBolte.">
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      {!items && !error && <p className="mt-4 text-sm text-ink-300">Loading…</p>}
      {items && items.length === 0 && (
        <p className="mt-4 text-sm text-ink-300">
          No notifications yet. Make a{' '}
          <Link to="/predict" className="font-medium text-brand-300 hover:text-cocoa">
            prediction
          </Link>{' '}
          or play the{' '}
          <Link to="/challenge" className="font-medium text-brand-300 hover:text-cocoa">
            weekly challenge
          </Link>{' '}
          and results will appear here.
        </p>
      )}
      {items && items.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {items.map((n) => {
            const Icon = kindIcon[n.kind] ?? Bell;
            const body = (
              <div className={`flex gap-3 rounded-2xl border bg-white px-4 py-3.5 ${n.read ? 'border-ink-600' : 'border-brand-400'}`}>
                <Icon size={19} className="mt-0.5 shrink-0 text-brand-400" />
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{n.title}</p>
                  {n.body && <p className="mt-0.5 text-sm text-ink-300">{n.body}</p>}
                  <p className="mt-1 text-xs text-ink-300">{formatDateTime(n.createdAt)}</p>
                </div>
              </div>
            );
            return <li key={n.id}>{n.link ? <Link to={n.link}>{body}</Link> : body}</li>;
          })}
        </ul>
      )}

      {/* Browser permission is asked only when the person chooses to. */}
      <section className="mt-8 rounded-2xl border border-ink-600 bg-white p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold">
          <Info size={16} /> Alerts outside this page
        </p>
        {push === 'unsupported' && <p className="mt-1 text-ink-300">This browser does not support notifications. Check this page for updates.</p>}
        {push === 'denied' && <p className="mt-1 text-ink-300">Notifications are blocked for this site in your browser settings.</p>}
        {push === 'granted' && (
          <p className="mt-1 text-ink-300">
            Browser notifications are allowed. Phone alerts for results are not switched on yet; for now, new items appear here and on the bell.
          </p>
        )}
        {push === 'default' && (
          <>
            <p className="mt-1 text-ink-300">New items always appear here. You can also allow browser notifications for when alerts outside this page are switched on.</p>
            <button
              type="button"
              onClick={() => Notification.requestPermission().then((p) => setPush(p as PushState))}
              className="mt-3 rounded-full bg-ink-700 px-4 py-2 font-medium hover:bg-ink-600"
            >
              Allow browser notifications
            </button>
          </>
        )}
      </section>
    </Page>
  );
}

// ------------------------------------------------------------------ legal

const H = ({ children }: { children: ReactNode }) => <h2 className="mt-6 font-display text-lg font-bold">{children}</h2>;
const P = ({ children }: { children: ReactNode }) => <p className="mt-2 text-sm leading-relaxed">{children}</p>;

function Draft() {
  return (
    <p className="mt-4 rounded-xl bg-[#FFF1C2] px-3 py-2 text-xs leading-relaxed text-cocoa">
      Plain-language summary. It should be reviewed by a lawyer before KyaBolte runs prizes or sponsored campaigns at scale.
    </p>
  );
}

export function TermsPage() {
  return (
    <Page title="Terms of use" intro="The short version of how KyaBolte works and what we ask of you.">
      <Draft />
      <H>What KyaBolte is</H>
      <P>
        KyaBolte is an entertainment platform for opinion polls, predictions and quizzes. Results show what people who use KyaBolte chose. They
        are not a scientific survey and do not represent India or any group as a whole.
      </P>
      <H>Voting</H>
      <P>
        You can vote without an account. Each person gets one vote per question. Votes are final unless a question says you can change your mind.
        Do not use scripts, multiple devices or other tricks to vote more than once; we may remove votes that break this rule.
      </P>
      <H>Your reasons (POVs)</H>
      <P>
        A reason you write is private unless you tick “Show my reason to other voters”. Then people who voted on that question can read it,
        without your name, and so can anyone once voting on it has closed. All reasons, private ones too, can count towards an AI-written summary of many reasons, which is clearly labelled. Do
        not include links, contact details or anything abusive. We may hide reasons that break these rules.
      </P>
      <H>Predictions and points</H>
      <P>
        Predictions are free. There are no deposits, entry fees, bets or cash stakes, and points have no cash value and cannot be bought, sold or
        exchanged. Results are entered by KyaBolte staff only after the outcome is verified. A prediction may be cancelled if the event does not
        take place; no points are given then.
      </P>
      <H>Weekly challenge and prizes</H>
      <P>
        The weekly challenge is free to enter. A prize is offered only when it is shown on the challenge page; its rules, eligibility and how
        winners are chosen are shown there too. Only accounts can win. Winners are announced on the challenge page and by notification.
      </P>
      <H>Sponsored questions</H>
      <P>
        Some questions are sponsored and always carry a Sponsored label. Sponsors never see who voted and cannot change results.
      </P>
      <H>Elections</H>
      <P>
        Questions about elections are opinion polls of KyaBolte users. They are not exit polls or forecasts, and we follow election-period rules
        on publishing poll results where they apply.
      </P>
      <H>Your account</H>
      <P>
        You can download or delete your data at any time from your profile. See the <Link to="/privacy" className="font-medium text-brand-300">privacy policy</Link>.
      </P>
    </Page>
  );
}

export function PrivacyPage() {
  return (
    <Page title="Privacy" intro="What we store, why, and what you can do about it.">
      <Draft />
      <H>What we store</H>
      <P>
        Guests get a random identity in this browser so each person votes once. If you create an account we store your email and the display
        name you choose. We store your votes, the reasons you write, likes, saves, predictions, challenge answers and points.
      </P>
      <H>To prevent abuse</H>
      <P>
        We keep a one-way scrambled form of your network address (not the address itself) to limit repeated votes from one network. We count
        anonymous usage events, such as a question being viewed or shared, to understand what people enjoy. These are not linked to your name.
      </P>
      <H>What others see</H>
      <P>
        Others see only totals and percentages of votes. A reason you write is shown to other voters (and to anyone once voting has closed) only if
        you choose to share it, and never with your name. Leaderboards and winner lists show only your display name or an automatic nickname, never your email.
      </P>
      <H>AI summaries</H>
      <P>
        To summarise reasons, the text of reasons (without any name, email, account id or network data) is sent to an AI provider. The summary
        is labelled as AI-generated.
      </P>
      <H>Sponsors and research</H>
      <P>We do not sell data that identifies you. Sponsors and research clients see only totals and groups large enough to keep people anonymous.</P>
      <H>Your choices</H>
      <P>
        From your profile you can download everything stored for you, or delete it. Deleting removes your votes, reasons, saves, predictions,
        points and challenge entries.
      </P>
    </Page>
  );
}
