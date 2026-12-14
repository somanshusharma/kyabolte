export class AppError extends Error {}

/** Database functions signal problems with short codes; this is what people see. */
const MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: 'Please reload the page and try again.',
  POLL_NOT_FOUND: 'This question is not available.',
  POLL_CLOSED: 'Voting has closed for this question.',
  INVALID_OPTION: 'That answer is not part of this question.',
  RATE_LIMITED: 'Too many votes from this network right now. Please wait a minute and try again.',
  FORBIDDEN: 'This account does not have admin access.',
  INVALID_QUESTION: 'Write a question between 5 and 200 characters.',
  INVALID_OPTIONS: 'Add 2 to 4 different answer options, each up to 80 characters.',
  INVALID_CATEGORY: 'Choose a category.',
  INVALID_SCHEDULE: 'Pick a publish time in the future.',
  INVALID_CLOSING: 'The closing time must be after the poll goes live.',
  INVALID_IMAGE: 'The image link is not valid.',
  INVALID_STATUS: 'That status is not valid.',
  POLL_HAS_VOTES: 'This poll already has votes, so its question and options are locked.',
};

export function friendlyError(err: unknown): string {
  if (err instanceof AppError) return err.message;
  const raw = (err as { message?: string })?.message ?? '';
  for (const [code, message] of Object.entries(MESSAGES)) if (raw.includes(code)) return message;
  if (/failed to fetch|networkerror|load failed/i.test(raw)) return 'You seem to be offline. Check your connection and try again.';
  if (/row-level security|permission denied/i.test(raw)) return 'This account is not allowed to do that.';
  if (/duplicate key/i.test(raw)) return 'That already exists.';
  return raw || 'Something went wrong. Please try again.';
}

const SHARE_KEY = 'kb_via_share';

/** True for the whole session when the visitor arrived through a shared link. */
export function arrivedViaShare(): boolean {
  try {
    if (new URLSearchParams(window.location.search).get('ref') === 'share') sessionStorage.setItem(SHARE_KEY, '1');
    return sessionStorage.getItem(SHARE_KEY) === '1';
  } catch {
    return false;
  }
}

export const formatCount = (n: number) => n.toLocaleString('en-IN');
export const votesLabel = (n: number) => `${formatCount(n)} ${n === 1 ? 'vote' : 'votes'}`;

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** datetime-local inputs work in local time without a zone. */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null);
