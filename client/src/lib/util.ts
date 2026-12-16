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
  // Public features
  VOTE_FIRST: 'Vote first, then tell us why.',
  POV_EXISTS: 'You have already shared your reason for this question.',
  INVALID_POV: 'Write between 10 and 500 characters, in words.',
  POV_LINK: 'Please leave out links.',
  POV_PERSONAL_INFO: 'Please leave out phone numbers and email addresses.',
  PREDICTION_NOT_FOUND: 'This prediction is not available.',
  PREDICTION_LOCKED: 'Predictions for this question are closed.',
  ALREADY_PREDICTED: 'You have already made your prediction. It cannot be changed.',
  CHALLENGE_NOT_FOUND: 'This challenge is not available.',
  CHALLENGE_CLOSED: 'This challenge is not open right now.',
  ALREADY_SUBMITTED: 'You have already played this challenge.',
  INVALID_NAME: 'Use 2 to 40 characters, without links or contact details.',
  ADMIN_ACCOUNT: 'Admin accounts cannot be deleted from here.',
  // Admin: public features
  INVALID_MEDIA: 'Image, audio and video links must start with https://, or with / for a file on this site.',
  INVALID_CAPTIONS: 'Each caption needs a start, an end after it, and 1 to 200 characters of text (up to 80 captions).',
  TEXT_TOO_LONG: 'Keep the context under 400 characters and the campaign note under 200.',
  INVALID_DEADLINE: 'Pick a deadline in the future.',
  INVALID_POINTS: 'Points must be between 1 and 1,000.',
  PREDICTION_HAS_ENTRIES: 'People have already predicted, so the question, options and points are locked.',
  PREDICTION_RESOLVED: 'This prediction already has a result.',
  PREDICTION_NOT_LOCKED: 'Enter the result only after the deadline has passed.',
  RESOLUTION_NOTE_REQUIRED: 'Explain how the result was verified (up to 400 characters).',
  INVALID_SOURCE: 'The source link must start with https://.',
  INVALID_DATES: 'The closing time must be after the opening time.',
  CHALLENGE_NEEDS_20: 'A challenge needs exactly 20 questions, each with a correct answer, before it can go live.',
  CHALLENGE_HAS_ENTRIES: 'People have already played, so this challenge cannot go back to draft or be deleted.',
  CHALLENGE_STILL_OPEN: 'Announce results only after the challenge closes.',
  INVALID_WINNERS: 'Choose between 0 and 100 winners.',
  INVALID_KIND: 'That notification type is not available.',
  INVALID_NOTIFICATION: 'Write a title (up to 120 characters), a message under 400, and a link that starts with /.',
  // Slide content and formats
  INVALID_BLOCKS: 'Check the content blocks: links must start with https://, galleries take 2 to 6 images, and text must fit its limit.',
  INVALID_LAYOUT: 'That layout is not available.',
  INVALID_FORMAT: 'That format is not available.',
  YES_NO_NEEDS_TWO_OPTIONS: 'A YES/NO poll needs exactly two options.',
  IMAGE_CHOICE_NEEDS_IMAGES: 'Image options need a picture for every option.',
  INVALID_CONFIG: 'Check the format settings: the range, the teams, the dates or the items to rank.',
  INVALID_ANSWER: 'That answer is outside what this prediction accepts. Check the range and try again.',
  INVALID_RESULT: 'Enter the verified result in the shape this format needs.',
  INVALID_CONFIDENCE: 'Pick a confidence between 50% and 100%.',
  INVALID_REVEAL: 'Choose when people see how others predicted.',
  INVALID_SIMULATION: 'Simulated results need one whole number, 0 or more, for every option.',
  TEST_FLAG_LOCKED: 'This poll already has votes, so it cannot switch between test and real content. Reset its votes first.',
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
