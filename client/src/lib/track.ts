import { supabase } from './supabase';
import { arrivedViaShare } from './util';

/**
 * Anonymous behaviour tracking for the admin analytics.
 *
 * Identity: a random device id kept in this browser and a session id that
 * rotates after 30 minutes without activity. Neither is linked to a name,
 * email or phone. The database validates every event (see track_events) and
 * stamps it with server time, so nothing here is trusted for vote counts.
 *
 * Tracking must never break or slow the product: events are batched, sent in
 * the background, and failures are dropped.
 */

export type EventType =
  | 'poll_viewed'
  | 'poll_swiped'
  | 'vote_submitted'
  | 'results_viewed'
  | 'pov_submitted'
  | 'poll_liked'
  | 'poll_shared'
  | 'poll_saved'
  | 'audio_played'
  | 'audio_completed'
  | 'prediction_submitted'
  | 'challenge_completed';

interface QueuedEvent {
  type: EventType;
  poll_id?: string;
  props?: Record<string, string | number | boolean>;
}

const DEVICE_KEY = 'kb_device';
const SESSION_KEY = 'kb_session';
const IDLE_MS = 30 * 60 * 1000;
const FLUSH_MS = 4000;
const HEARTBEAT_MS = 60 * 1000;

let queue: QueuedEvent[] = [];
let timer: number | undefined;
let started = false;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function deviceId(): string {
  const store = storage();
  let id = store?.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    store?.setItem(DEVICE_KEY, id);
  }
  return id;
}

/** The current session id; a new one after 30 minutes idle. */
function sessionId(): string {
  const store = storage();
  const now = Date.now();
  try {
    const saved = JSON.parse(store?.getItem(SESSION_KEY) ?? 'null') as { id: string; at: number } | null;
    if (saved && now - saved.at < IDLE_MS) {
      store?.setItem(SESSION_KEY, JSON.stringify({ id: saved.id, at: now }));
      return saved.id;
    }
  } catch {
    // fall through to a new session
  }
  const id = crypto.randomUUID();
  store?.setItem(SESSION_KEY, JSON.stringify({ id, at: now }));
  return id;
}

function context() {
  const width = window.innerWidth;
  const device = width < 640 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  let entry = 'direct';
  if (arrivedViaShare()) entry = 'share';
  else if (/google\.|bing\.|duckduckgo\.|yahoo\./i.test(document.referrer)) entry = 'search';
  else if (document.referrer && !document.referrer.startsWith(window.location.origin)) entry = 'other';
  return { device, entry };
}

function send(events: QueuedEvent[]) {
  supabase
    .rpc('track_events', { p_session_id: sessionId(), p_device_id: deviceId(), p_events: events, p_context: context() })
    .then(
      () => {},
      () => {},
    );
}

export function flush() {
  window.clearTimeout(timer);
  timer = undefined;
  if (queue.length === 0) return;
  const batch = queue.slice(0, 50);
  queue = queue.slice(50);
  send(batch);
  if (queue.length) timer = window.setTimeout(flush, FLUSH_MS);
}

function start() {
  if (started) return;
  started = true;
  // Heartbeat while the page is visible: keeps "active now" and session length honest.
  window.setInterval(() => {
    if (document.visibilityState === 'visible') send([]);
  }, HEARTBEAT_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  send([]);
}

/** Records one event. Never throws. */
export function track(type: EventType, pollId?: string, props?: QueuedEvent['props']) {
  try {
    // The admin panel is not audience behaviour.
    if (window.location.pathname.startsWith('/admin')) return;
    start();
    queue.push({ type, poll_id: pollId, props });
    if (queue.length >= 20) flush();
    else if (timer === undefined) timer = window.setTimeout(flush, FLUSH_MS);
  } catch {
    // ignore
  }
}
