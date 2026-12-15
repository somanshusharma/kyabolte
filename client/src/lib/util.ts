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
  INVALID_OPTIONS: 'Check the answer options: fill in every one and keep them different (polls take 2 to 4 options of up to 80 characters).',
  INVALID_CATEGORY: 'Choose a category.',
  INVALID_SCHEDULE: 'Pick a publish time in the future.',
  INVALID_CLOSING: 'The closing time must be after the poll goes live.',
  INVALID_IMAGE: 'The image link is not valid.',
  INVALID_STATUS: 'That status is not valid.',
  POLL_HAS_VOTES: 'This poll already has votes, so its question and options are locked.',
  // Analytics
  INVALID_RANGE: 'Choose a date range of up to 400 days that ends after it starts.',
  INVALID_INTERVAL: 'That interval is not available.',
  INVALID_EVENT: 'That event type is not reported.',
  INVALID_MODE: 'That trending view is not available.',
  // Research
  SURVEY_NOT_FOUND: 'This survey is not available.',
  SURVEY_CLOSED: 'This survey is not accepting responses right now.',
  ALREADY_RESPONDED: 'You have already answered this survey. Thank you!',
  INVALID_ANSWERS: 'Some answers could not be accepted. Please check them and try again.',
  ANSWER_REQUIRED: 'Please answer every required question.',
  PROJECT_NOT_FOUND: 'This research project no longer exists.',
  PROJECT_NOT_READY: 'Add a survey with at least one question before launching.',
  PROJECT_ENDED: 'The end date has passed. Move it later before launching.',
  PROJECT_NOT_COMPLETED: 'Mark the project completed before generating a report.',
  NO_RESPONSES: 'There are no responses to report on yet.',
  NO_REPORT: 'Generate a report first.',
  REPORT_NOT_FOUND: 'This report no longer exists.',
  SURVEY_HAS_RESPONSES: 'This survey already has responses, so its questions are locked.',
  INVALID_TITLE: 'Write a title of 3 to 160 characters.',
  INVALID_SPONSOR: 'Write a sponsor label of 2 to 80 characters, for example “Sponsored research by Acme Foods”.',
  INVALID_INTRO: 'Keep the introduction under 1,000 characters.',
  INVALID_QUESTIONS: 'Add between 1 and 20 questions.',
  ONE_SEGMENT_ONLY: 'Only one question per survey can be used for breakdowns.',
  INVALID_QUESTION_KIND: 'That question type is not supported.',
  INVALID_PROMPT: 'Every question needs 3 to 300 characters of text.',
  ACCOUNT_NOT_FOUND: 'No account uses that email. Ask the person to sign up first.',
};

export function friendlyError(err: unknown): string {
  if (err instanceof AppError) return err.message;
  const raw = (err as { message?: string })?.message ?? '';
  // Whole-code match, so INVALID_OPTION does not also catch INVALID_OPTIONS.
  for (const [code, message] of Object.entries(MESSAGES)) if (new RegExp(`\\b${code}\\b`).test(raw)) return message;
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
