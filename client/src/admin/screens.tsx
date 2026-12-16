import { Archive, BarChart3, Check, Copy, ExternalLink, ImagePlus, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { brand } from '../brand';
import {
  addCategory,
  deletePoll,
  fetchOverview,
  fetchPollAnalytics,
  fetchSettings,
  listCategories,
  listPolls,
  resetVotes,
  saveSettings,
  setPollStatus,
  updateCategory,
  uploadPollImage,
} from '../lib/admin';
import { useAuth } from '../lib/auth';
import { applySiteBackground } from '../lib/data';
import { copyText } from '../lib/share';
import { supabaseHost } from '../lib/supabase';
import { formatCount, formatDateTime, friendlyError } from '../lib/util';
import type { AdminCategory, AdminPoll, Overview, PollAnalytics, Settings } from '../types';
import { ErrorNote, Loading, PageTitle, Pill, StatusBadge, Toggle, card, displayStatus, ghost, input, label, pollLink, primary, small } from './ui';

/** Loads data for a screen and exposes loading, error and reload. */
function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    setError('');
    load().then(setData).catch((err) => setError(friendlyError(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, error, reload, setData };
}

function Retry({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <ErrorNote>{error}</ErrorNote>
      <button type="button" onClick={onRetry} className={ghost}>Try again</button>
    </div>
  );
}

function Stat({ title, value, hint }: { title: string; value: number | string; hint?: string }) {
  return (
    <div className={card}>
      <p className="text-sm font-semibold text-stone-500">{title}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums text-cocoa">{typeof value === 'number' ? formatCount(value) : value}</p>
      {hint && <p className="mt-0.5 text-sm text-stone-500">{hint}</p>}
    </div>
  );
}

function CopyLink({ slug, className = small }: { slug: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        if (await copyText(pollLink(slug))) {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }
      }}
    >
      {copied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy link'}
    </button>
  );
}

// ------------------------------------------------------------ Dashboard

export function Dashboard() {
  const { data, error, reload } = useLoad<Overview>(fetchOverview);

  return (
    <div>
      <PageTitle title="Dashboard" />
      <Link to="/admin/create" className={`${primary} min-h-14 w-full text-lg`}>
        <Plus size={22} /> Create Poll
      </Link>

      {error && <div className="mt-5"><Retry error={error} onRetry={reload} /></div>}
      {!data && !error && <Loading what="your numbers" />}
      {data && (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Stat title="Published polls" value={data.publishedPolls} />
            <Stat title="Total votes" value={data.totalVotes} hint={`${formatCount(data.votes24h)} in the last 24h`} />
            <Stat title="Active polls" value={data.activePolls} hint="Open for voting now" />
            <Stat title="Registered users" value={data.registeredUsers} />
          </div>
          {(data.scheduledPolls > 0 || data.draftPolls > 0) && (
            <p className="mt-3 text-sm text-stone-600">
              {data.scheduledPolls > 0 && `${data.scheduledPolls} scheduled`}
              {data.scheduledPolls > 0 && data.draftPolls > 0 && ' · '}
              {data.draftPolls > 0 && `${data.draftPolls} in draft`}
              {' · '}
              <Link to="/admin/polls" className="font-semibold text-teal-700">Manage</Link>
            </p>
          )}

          <h2 className="mb-2 mt-7 text-lg font-bold text-cocoa">Recent poll performance</h2>
          {data.recent.length === 0 ? (
            <p className={`${card} text-base text-stone-600`}>No published polls yet. Create your first one above.</p>
          ) : (
            <ul className="space-y-2">
              {data.recent.map((p) => (
                <li key={p.id}>
                  <Link to={`/admin/polls/${p.id}/results`} className={`${card} flex items-center justify-between gap-4 hover:border-teal-400`}>
                    <span className="min-w-0">
                      <span className="block text-base font-semibold leading-snug text-cocoa">{p.question}</span>
                      {p.publishedAt && <span className="text-sm text-stone-500">{formatDateTime(p.publishedAt)}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-xl font-bold tabular-nums text-cocoa">{formatCount(p.totalVotes)}</span>
                      <span className="text-sm text-stone-500">{p.votes24h > 0 ? `+${formatCount(p.votes24h)} today` : 'votes'}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// --------------------------------------------------------- Manage Polls

const filters = ['All', 'Published', 'Scheduled', 'Draft', 'Closed', 'Archived', 'Test'] as const;

function PollCardRow({ poll, onChanged, onError }: { poll: AdminPoll; onChanged: () => void; onError: (message: string) => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const shown = displayStatus(poll).text;
  const isPublic = shown === 'Published' || shown === 'Closed';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      onChanged();
    } catch (err) {
      onError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={poll.status} scheduledAt={poll.scheduledAt} closesAt={poll.closesAt} />
            {poll.isTest && <Pill tone="amber">Test</Pill>}
            <span className="text-sm font-medium text-stone-500">{poll.categoryName}</span>
            {poll.featured && <span className="text-sm font-semibold text-orange-600">Featured</span>}
            {poll.sponsored && <span className="text-sm font-semibold text-stone-600">Sponsored</span>}
          </div>
          <p className="mt-1.5 text-base font-semibold leading-snug text-cocoa">{poll.question}</p>
          <p className="mt-1 text-sm text-stone-500">
            {shown === 'Scheduled' && poll.scheduledAt
              ? `Publishes ${formatDateTime(poll.scheduledAt)}`
              : poll.publishedAt
                ? `Published ${formatDateTime(poll.publishedAt)}`
                : `Created ${formatDateTime(poll.createdAt)}`}
            {poll.closesAt && shown !== 'Closed' ? ` · closes ${formatDateTime(poll.closesAt)}` : ''}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold tabular-nums text-cocoa">{formatCount(poll.totalVotes)}</p>
          <p className="text-sm text-stone-500">{poll.totalVotes === 1 ? 'vote' : 'votes'}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {poll.status !== 'published' && (
          <button type="button" disabled={busy} onClick={() => run(() => setPollStatus(poll.id, 'published'))} className={`${small} border-teal-700 bg-teal-700 text-white hover:bg-teal-800`}>
            {poll.status === 'archived' ? 'Restore & publish' : 'Publish now'}
          </button>
        )}
        {poll.status === 'published' && (
          <button type="button" disabled={busy} onClick={() => run(() => setPollStatus(poll.id, 'draft'))} className={small}>Unpublish</button>
        )}
        <Link to={`/admin/polls/${poll.id}/edit`} className={small}><Pencil size={16} /> Edit</Link>
        <Link to={`/admin/polls/${poll.id}/results`} className={small}><BarChart3 size={16} /> Results</Link>
        <Link to={`/admin/create?from=${poll.id}`} className={small}><Copy size={16} /> Duplicate</Link>
        {isPublic && <CopyLink slug={poll.slug} />}
        {poll.status !== 'archived' && (
          <button type="button" disabled={busy} onClick={() => run(() => setPollStatus(poll.id, 'archived'))} className={small}><Archive size={16} /> Archive</button>
        )}
        {!confirmDelete && (
          <button type="button" onClick={() => setConfirmDelete(true)} className={`${small} text-red-700`}><Trash2 size={16} /> Delete</button>
        )}
      </div>

      {confirmDelete && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-sm font-semibold text-red-800">
            Delete this poll{poll.totalVotes > 0 ? ` and its ${formatCount(poll.totalVotes)} ${poll.totalVotes === 1 ? 'vote' : 'votes'}` : ''} permanently? This cannot be undone.
            {poll.totalVotes > 0 && ' To just hide it, use Archive instead.'}
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={() => run(() => deletePoll(poll.id))} className={`${small} border-red-600 bg-red-600 text-white hover:bg-red-700`}>Yes, delete</button>
            <button type="button" onClick={() => setConfirmDelete(false)} className={small}>Keep it</button>
          </div>
        </div>
      )}
    </li>
  );
}

export function ManagePolls() {
  const { data: polls, error, reload } = useLoad<AdminPoll[]>(listPolls);
  const [filter, setFilter] = useState<(typeof filters)[number]>('All');
  const [actionError, setActionError] = useState('');

  const shown = polls?.filter((p) => filter === 'All' || (filter === 'Test' ? p.isTest : displayStatus(p).text === filter)) ?? [];

  return (
    <div>
      <PageTitle title="Manage Polls">
        <Link to="/admin/create" className={`${primary} hidden md:inline-flex`}><Plus size={20} /> Create Poll</Link>
      </PageTitle>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="tablist" aria-label="Filter by status">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${filter === f ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white text-stone-700'}`}
          >
            {f}
          </button>
        ))}
      </div>

      {actionError && <div className="mb-3"><ErrorNote>{actionError}</ErrorNote></div>}
      {error && <Retry error={error} onRetry={reload} />}
      {!polls && !error && <Loading what="polls" />}
      {polls && shown.length === 0 && (
        <div className={`${card} text-center`}>
          <p className="text-base text-stone-600">{polls.length === 0 ? 'No polls yet.' : `No ${filter.toLowerCase()} polls.`}</p>
          <Link to="/admin/create" className={`${primary} mt-3`}><Plus size={20} /> Create Poll</Link>
        </div>
      )}
      <ul className="space-y-3">
        {shown.map((p) => (
          <PollCardRow
            key={p.id}
            poll={p}
            onChanged={() => {
              setActionError('');
              reload();
            }}
            onError={setActionError}
          />
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------- Poll results

function Bars({ items }: { items: { label: string; value: number; sub: string }[] }) {
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-base font-medium text-stone-800">{it.label}</span>
            <span className="shrink-0 text-base font-bold tabular-nums text-cocoa">{it.sub}</span>
          </div>
          <div className="mt-1 h-3 overflow-hidden rounded-full bg-stone-100">
            <div className="h-full rounded-full bg-teal-700" style={{ width: `${it.value}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PollResults() {
  const { id = '' } = useParams();
  const { data, error, reload } = useLoad<PollAnalytics>(() => fetchPollAnalytics(id), [id]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [actionError, setActionError] = useState('');

  if (error) return <Retry error={error} onRetry={reload} />;
  if (!data) return <Loading what="results" />;

  const peak = Math.max(1, ...data.activity.map((a) => a.votes));
  const shareTotal = Object.values(data.shares).reduce((s, n) => s + (n ?? 0), 0);
  const shareNames = { whatsapp: 'WhatsApp', native: 'Share sheet', copy: 'Link copied', download: 'Image saved' } as const;
  const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const isPublic = ['Published', 'Closed'].includes(displayStatus(data).text);

  return (
    <div>
      <Link to="/admin/polls" className="mb-3 hidden min-h-11 items-center text-sm font-semibold text-stone-600 md:inline-flex">← Manage Polls</Link>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={data.status} scheduledAt={data.scheduledAt} closesAt={data.closesAt} />
        <span className="text-sm font-medium text-stone-500">{data.category}</span>
      </div>
      <h1 className="mt-2 text-2xl font-bold leading-tight text-cocoa">{data.question}</h1>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to={`/admin/polls/${data.id}/edit`} className={small}><Pencil size={16} /> Edit</Link>
        {isPublic && <CopyLink slug={data.slug} />}
        {isPublic && <a href={`/p/${data.slug}`} target="_blank" rel="noopener noreferrer" className={small}><ExternalLink size={16} /> View</a>}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-3">
        <Stat title="Votes" value={data.totalVotes} />
        <Stat title="Views" value={data.views} />
        <Stat title="Shares" value={shareTotal} />
      </div>

      <section className={`${card} mt-4`}>
        <h2 className="mb-3 text-lg font-bold text-cocoa">Results</h2>
        {data.totalVotes === 0 ? (
          <p className="text-base text-stone-600">No votes yet.</p>
        ) : (
          <Bars items={data.options.map((o) => ({ label: o.text, value: o.pct, sub: `${o.pct}% · ${formatCount(o.votes)}` }))} />
        )}
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="text-lg font-bold text-cocoa">Votes per day</h2>
        <p className="text-sm text-stone-500">Last 14 days, Indian time</p>
        <div className="mt-4 flex h-28 items-end gap-1" role="img" aria-label={`Votes per day: ${data.activity.map((a) => `${day(a.day)} ${a.votes}`).join(', ')}`}>
          {data.activity.map((a) => (
            <div key={a.day} className="flex h-full flex-1 flex-col justify-end" title={`${day(a.day)}: ${a.votes}`}>
              <div className={`rounded-t ${a.votes ? 'bg-teal-700' : 'bg-stone-200'}`} style={{ height: a.votes ? `${Math.max(6, (a.votes / peak) * 100)}%` : '3px' }} />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-sm text-stone-500">
          <span>{day(data.activity[0].day)}</span>
          <span>Busiest day: {formatCount(peak === 1 && data.totalVotes === 0 ? 0 : peak)}</span>
          <span>Today</span>
        </div>
      </section>

      <section className={`${card} mt-4`}>
        <h2 className="mb-2 text-lg font-bold text-cocoa">Sharing</h2>
        {shareTotal === 0 ? (
          <p className="text-base text-stone-600">No share taps recorded yet.</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {(Object.keys(shareNames) as (keyof typeof shareNames)[]).filter((k) => data.shares[k]).map((k) => (
              <li key={k} className="flex justify-between py-2 text-base">
                <span className="text-stone-700">{shareNames[k]}</span>
                <span className="font-bold tabular-nums text-cocoa">{formatCount(data.shares[k] ?? 0)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-stone-500">{formatCount(data.votesViaShare)} of the votes came from people who arrived through a shared link.</p>
      </section>

      {data.totalVotes > 0 && (
        <section className={`${card} mt-4 border-red-200`}>
          <h2 className="text-lg font-bold text-cocoa">Reset votes</h2>
          <p className="mt-1 text-sm text-stone-600">Deletes every vote on this poll so its question or options can be changed. This cannot be undone.</p>
          {actionError && <div className="mt-2"><ErrorNote>{actionError}</ErrorNote></div>}
          {confirmReset ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={`${small} border-red-600 bg-red-600 text-white hover:bg-red-700`}
                onClick={async () => {
                  try {
                    await resetVotes(data.id);
                    setConfirmReset(false);
                    reload();
                  } catch (err) {
                    setActionError(friendlyError(err));
                  }
                }}
              >
                Yes, delete all {formatCount(data.totalVotes)} votes
              </button>
              <button type="button" className={small} onClick={() => setConfirmReset(false)}>Cancel</button>
            </div>
          ) : (
            <button type="button" className={`${small} mt-3 text-red-700`} onClick={() => setConfirmReset(true)}><RotateCcw size={16} /> Reset votes…</button>
          )}
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------- Analytics

export function Analytics() {
  const overview = useLoad<Overview>(fetchOverview);
  const polls = useLoad<AdminPoll[]>(listPolls);
  const error = overview.error || polls.error;
  const ranked = polls.data?.filter((p) => p.status !== 'draft').sort((a, b) => b.totalVotes - a.totalVotes) ?? [];
  const o = overview.data;

  return (
    <div>
      <PageTitle title="Analytics" />
      {error && <Retry error={error} onRetry={() => { overview.reload(); polls.reload(); }} />}
      {!o && !error && <Loading what="analytics" />}
      {o && (
        <>
          <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
            <p className="text-sm font-semibold text-teal-800">Weekly returning voters</p>
            <p className="mt-1 text-4xl font-bold tabular-nums text-teal-900">{formatCount(o.weeklyReturningVoters)}</p>
            <p className="mt-1 text-sm text-teal-800">
              voted this week and the week before, out of {formatCount(o.votersThisWeek)} {o.votersThisWeek === 1 ? 'voter' : 'voters'} this week
            </p>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
            <Stat title="Total votes" value={o.totalVotes} />
            <Stat title="Votes in 24h" value={o.votes24h} />
            <Stat title="Guest voters" value={o.guestVoters} hint="Voted without an account" />
            <Stat title="Registered users" value={o.registeredUsers} />
            <Stat title="Poll views" value={o.views} />
            <Stat title="Share taps" value={o.shareClicks} hint={o.totalVotes ? `${Math.round((o.shareClicks / o.totalVotes) * 1000) / 10}% of votes` : undefined} />
          </div>
        </>
      )}

      <h2 className="mb-2 mt-7 text-lg font-bold text-cocoa">Polls by votes</h2>
      {!polls.data && !error && <Loading what="polls" />}
      {polls.data && ranked.length === 0 && <p className={`${card} text-base text-stone-600`}>No published polls yet.</p>}
      <ul className="space-y-2">
        {ranked.map((p) => (
          <li key={p.id}>
            <Link to={`/admin/polls/${p.id}/results`} className={`${card} flex items-center justify-between gap-4 hover:border-teal-400`}>
              <span className="min-w-0">
                <span className="block text-base font-semibold leading-snug text-cocoa">{p.question}</span>
                <span className="text-sm text-stone-500">{p.categoryName}</span>
              </span>
              <span className="shrink-0 text-xl font-bold tabular-nums text-cocoa">{formatCount(p.totalVotes)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------ Categories

function CategoryRow({ category, onSaved, onError }: { category: AdminCategory; onSaved: () => void; onError: (m: string) => void }) {
  const [name, setName] = useState(category.name);
  const [order, setOrder] = useState(String(category.displayOrder));
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== category.name || order !== String(category.displayOrder);

  const save = async (isActive: boolean) => {
    setBusy(true);
    try {
      await updateCategory(category.id, { name, displayOrder: Number(order) || 0, isActive });
      onSaved();
    } catch (err) {
      onError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className={card}>
      <div className="flex gap-2">
        <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label={`Name of ${category.name}`} className={input} />
        <input type="number" inputMode="numeric" min={0} max={999} value={order} onChange={(e) => setOrder(e.target.value)} aria-label={`Position of ${category.name}`} className={`${input} w-20 px-2 text-center`} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <div className="flex-1"><Toggle checked={category.isActive} onChange={(v) => void save(v)} title={category.isActive ? 'Shown to users' : 'Hidden'} /></div>
        <button type="button" disabled={!dirty || busy || name.trim().length < 2} onClick={() => void save(category.isActive)} className={small}>Save</button>
      </div>
    </li>
  );
}

export function Categories() {
  const { data, error, reload } = useLoad<AdminCategory[]>(listCategories);
  const [name, setName] = useState('');
  const [actionError, setActionError] = useState('');

  async function add(e: FormEvent) {
    e.preventDefault();
    try {
      await addCategory(name, data?.length ?? 0);
      setName('');
      setActionError('');
      reload();
    } catch (err) {
      setActionError(friendlyError(err));
    }
  }

  return (
    <div>
      <PageTitle title="Categories" />
      <form onSubmit={add} className="flex gap-2">
        <input required minLength={2} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="New category name" aria-label="New category name" className={input} />
        <button type="submit" className={`${primary} shrink-0`}><Plus size={20} /> Add</button>
      </form>
      <p className="mt-2 text-sm text-stone-500">Keep the list short. The number sets the order. Hidden categories keep their polls but leave the menu.</p>
      {actionError && <div className="mt-3"><ErrorNote>{actionError}</ErrorNote></div>}
      {error && <div className="mt-3"><Retry error={error} onRetry={reload} /></div>}
      {!data && !error && <Loading what="categories" />}
      {data && data.length === 0 && <p className={`${card} mt-4 text-base text-stone-600`}>No categories yet. Add your first one above.</p>}
      <ul className="mt-4 space-y-3">
        {data?.map((c) => (
          <CategoryRow key={`${c.id}-${c.name}-${c.displayOrder}-${c.isActive}`} category={c} onSaved={() => { setActionError(''); reload(); }} onError={setActionError} />
        ))}
      </ul>
    </div>
  );
}

// -------------------------------------------------------------- Settings

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${card} mt-4`}>
      <h2 className="mb-3 text-lg font-bold text-cocoa">{title}</h2>
      {children}
    </section>
  );
}

/** Lets the admin put any photo behind the public pages, and choose how strongly it shows. */
function SiteBackground({ settings, onSaved }: { settings: Settings; onSaved: (next: Settings) => void }) {
  const [url, setUrl] = useState(settings.backgroundImageUrl);
  const [opacity, setOpacity] = useState(settings.backgroundOpacity);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const dirty = url !== settings.backgroundImageUrl || opacity !== settings.backgroundOpacity;
  const wash = 1 - opacity / 100;

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      setUrl(await uploadPollImage(file, 'site'));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      const next = { ...settings, backgroundImageUrl: url, backgroundOpacity: opacity };
      await saveSettings(next);
      onSaved(next);
      applySiteBackground(url, opacity);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-base text-stone-700">
        Add any photo to show behind the home page and the question feed. It sits under a soft wash of the page colour so questions stay easy to read.
      </p>

      <div
        className="relative grid aspect-[16/9] place-items-center overflow-hidden rounded-2xl border border-stone-200 bg-[#FFF7EE] bg-cover bg-center"
        style={url ? { backgroundImage: `linear-gradient(rgba(255,247,238,${wash}), rgba(255,247,238,${wash})), url("${url}")` } : undefined}
        role="img"
        aria-label={url ? 'Preview of the site background' : 'No background photo'}
      >
        <div className="mx-6 w-full max-w-xs rounded-2xl border border-[#F0D9C6] bg-white p-4 text-[#1F1410] shadow-sm">
          <p className="text-lg font-bold leading-tight">Chai or coffee?</p>
          <p className="mt-2 rounded-xl border border-[#F0D9C6] px-3 py-2 text-sm font-medium">Chai</p>
          <p className="mt-1.5 rounded-xl border border-[#F0D9C6] px-3 py-2 text-sm font-medium">Coffee</p>
        </div>
        {uploading && <div className="absolute inset-0 grid place-items-center bg-white/70 text-base font-semibold text-stone-800">Uploading…</div>}
      </div>
      <p className="-mt-2 text-sm text-stone-500">{url ? 'Preview of how questions sit on your photo.' : 'No photo yet: the site uses its plain cream background.'}</p>

      <div className="flex flex-wrap gap-2">
        <label className={`${ghost} cursor-pointer`}>
          <ImagePlus size={20} /> {url ? 'Change photo' : 'Add a photo'}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {url && (
          <button type="button" onClick={() => setUrl(null)} className={`${ghost} text-red-700`}>
            <Trash2 size={18} /> Remove photo
          </button>
        )}
      </div>

      {url && (
        <div>
          <label className={label} htmlFor="bg-opacity">How strongly the photo shows: {opacity}%</label>
          <input id="bg-opacity" type="range" min={5} max={60} step={5} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="h-11 w-full accent-teal-700" />
          <p className="text-sm text-stone-500">Lower keeps text clearest. Above 40% busy photos can make questions harder to read.</p>
        </div>
      )}

      <ErrorNote>{error}</ErrorNote>
      <button type="button" disabled={!dirty || uploading || saving} onClick={() => void save()} className={primary}>
        {saved ? <><Check size={20} /> Saved</> : saving ? 'Saving…' : 'Save background'}
      </button>
      <p className="text-sm text-stone-500">Use only photos you own or have permission to use. Visitors see the change the next time they open the site.</p>
    </div>
  );
}

export function SettingsPage() {
  const { user, logout } = useAuth();
  const { data, error, reload, setData } = useLoad<Settings>(fetchSettings);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const standalone = window.matchMedia('(display-mode: standalone)').matches;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!data) return;
    setSaveError('');
    try {
      await saveSettings(data);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSaveError(friendlyError(err));
    }
  }
  type NumberKey = 'minVotesForSummary' | 'votesPerMinutePerIp' | 'votesPerPollPerIpPerDay';
  const num = (key: NumberKey, title: string, hint: string) =>
    data && (
      <div>
        <label className={label} htmlFor={key}>{title}</label>
        <input id={key} type="number" inputMode="numeric" min={1} required value={data[key]} onChange={(e) => setData({ ...data, [key]: Number(e.target.value) })} className={input} />
        <p className="mt-1 text-sm text-stone-500">{hint}</p>
      </div>
    );

  return (
    <div>
      <PageTitle title="Settings" />

      <section className={card}>
        <p className="text-sm font-semibold text-stone-500">Signed in as</p>
        <p className="break-all text-base font-semibold text-cocoa">{user?.email}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link to="/admin/categories" className={`${small} md:hidden`}>Manage categories</Link>
          <a href="/" target="_blank" rel="noopener noreferrer" className={small}><ExternalLink size={16} /> View site</a>
          <button type="button" onClick={() => void logout()} className={small}>Sign out</button>
        </div>
      </section>

      {!standalone && (
        <Section title="Use it like an app">
          <p className="text-base text-stone-700">Add {brand.name} Admin to your phone's home screen so it opens full screen in one tap.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-base text-stone-700">
            <li><b>iPhone:</b> in Safari, tap Share, then "Add to Home Screen".</li>
            <li><b>Android:</b> in Chrome, tap the menu, then "Add to Home screen" or "Install app".</li>
          </ul>
        </Section>
      )}

      <Section title="Site background">
        {error && <Retry error={error} onRetry={reload} />}
        {!data && !error && <Loading what="settings" />}
        {data && <SiteBackground settings={data} onSaved={setData} />}
      </Section>

      <Section title="Voting rules">
        {error && <Retry error={error} onRetry={reload} />}
        {!data && !error && <Loading what="settings" />}
        {data && (
          <form onSubmit={submit} className="space-y-4">
            {num('minVotesForSummary', 'Votes before the summary appears', 'Below this, voters see "results are still developing".')}
            {num('votesPerMinutePerIp', 'Votes per minute from one network', 'Stops scripts. Keep it generous: many phones share one mobile network address.')}
            {num('votesPerPollPerIpPerDay', 'Votes per poll per day from one network', 'A second limit against flooding a single poll.')}
            <ErrorNote>{saveError}</ErrorNote>
            <button type="submit" className={primary}>{saved ? <><Check size={20} /> Saved</> : 'Save rules'}</button>
          </form>
        )}
      </Section>

      <Section title="Connection">
        <p className="text-base text-stone-700">Supabase project</p>
        <p className="break-all font-mono text-sm text-stone-600">{supabaseHost}</p>
      </Section>
    </div>
  );
}
