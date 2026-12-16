import { Check, CheckCircle2, Clock, Copy, ExternalLink, Eye, ImagePlus, Plus, Send, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { getPoll, listCategories, resetVotes, savePoll, uploadPollImage } from '../lib/admin';
import { captionsToText, emptyContent, emptyMedia, emptyReveal, getPollContent, getPollMedia, getPollReveal, savePollContent, savePollMedia, savePollReveal, textToCaptions, type PollMedia } from '../lib/adminPlay';
import { buildResults } from '../lib/results';
import { FeedCard, resolveLayout } from '../components/FeedCard';
import { BlockEditor, blockProblems } from './BlockEditor';
import { CreateSwitcher } from './CreateSwitcher';
import { SlidePreview } from './SlidePreview';
import { copyText } from '../lib/share';
import { formatCount, formatDateTime, friendlyError, fromLocalInput, toLocalInput } from '../lib/util';
import type { AdminCategory, AdminPoll, ContentBlock, Poll, PollFormat, PollStatus, RevealBlock, SlideLayout } from '../types';
import { PollMediaSection } from './PollMediaSection';
import { ErrorNote, Loading, Toggle, ghost, input, label, pollLink, primary, small, whatsappLink } from './ui';

interface Saved {
  slug: string;
  status: PollStatus;
  question: string;
  scheduledAt: string | null;
}

function SuccessScreen({ saved, onAnother }: { saved: Saved; onAnother: () => void }) {
  const [copied, setCopied] = useState(false);
  const link = pollLink(saved.slug);
  const live = saved.status === 'published';
  const title =
    saved.status === 'published' ? 'Published!' : saved.status === 'scheduled' ? 'Scheduled' : saved.status === 'draft' ? 'Saved as draft' : 'Saved';
  const detail =
    saved.status === 'published'
      ? 'Your poll is live in the public feed now.'
      : saved.status === 'scheduled' && saved.scheduledAt
        ? `It will publish by itself on ${formatDateTime(saved.scheduledAt)}. You do not need to keep this page open.`
        : saved.status === 'draft'
          ? 'Only admins can see it. Publish it from Manage Polls when it is ready.'
          : 'This poll is archived and hidden from the public.';

  return (
    <div className="mx-auto max-w-md py-6 text-center">
      <CheckCircle2 size={56} className="mx-auto text-emerald-600" />
      <h1 className="mt-3 text-2xl font-bold text-cocoa">{title}</h1>
      <p className="mt-1 text-base text-stone-600">{detail}</p>
      <p className="mt-4 rounded-xl bg-white px-4 py-3 text-left text-base font-semibold text-cocoa ring-1 ring-stone-200">{saved.question}</p>

      {live ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="break-all rounded-xl bg-stone-100 px-4 py-3 text-left font-mono text-sm text-stone-700">{link}</p>
          <button
            type="button"
            className={primary}
            onClick={async () => {
              if (await copyText(link)) {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }
            }}
          >
            {copied ? <Check size={20} /> : <Copy size={20} />} {copied ? 'Link copied' : 'Copy link'}
          </button>
          <a href={whatsappLink(saved.question, saved.slug)} target="_blank" rel="noopener noreferrer" className={`${ghost} border-emerald-600 text-emerald-700`}>
            <Send size={20} /> Share on WhatsApp
          </a>
          <a href={`/p/${saved.slug}`} target="_blank" rel="noopener noreferrer" className={ghost}>
            <ExternalLink size={20} /> View poll
          </a>
        </div>
      ) : (
        <p className="mt-4 text-sm text-stone-500">The shareable link starts working once the poll is published.</p>
      )}

      <div className="mt-6 flex flex-col gap-3 border-t border-stone-200 pt-6">
        <button type="button" onClick={onAnother} className={live ? ghost : primary}>
          <Plus size={20} /> Create another poll
        </button>
        <Link to="/admin/polls" className="min-h-11 py-2 text-base font-semibold text-stone-600">Go to Manage Polls</Link>
      </div>
    </div>
  );
}

type Option = { id?: string; text: string; imageUrl?: string };

const FORMATS: { value: PollFormat; label: string; hint: string }[] = [
  { value: 'choice', label: 'Multiple choice', hint: '2 to 4 answers, each with a letter.' },
  { value: 'yes_no', label: 'YES / NO', hint: 'Two big answers side by side.' },
  { value: 'image_choice', label: 'Picture options', hint: 'Each answer has its own picture.' },
];
const LAYOUTS: { value: SlideLayout; label: string; hint: string }[] = [
  { value: 'auto', label: 'Automatic', hint: 'Follows the media: video full screen, photo on top, audio story, or a text poster.' },
  { value: 'photo', label: 'Photo on top', hint: 'The photo fills the top half; answers sit on solid ground below.' },
  { value: 'full', label: 'Full screen', hint: 'The photo or video fills the whole screen behind the question.' },
  { value: 'poster', label: 'Text poster', hint: 'Big type on a colour, no photo.' },
  { value: 'audio', label: 'Audio story', hint: 'Made for polls with an audio story.' },
];
const blankOptions = (): Option[] => [{ text: '' }, { text: '' }];

export function PollFormPage() {
  const { id: editId } = useParams();
  const [search] = useSearchParams();
  const duplicateFrom = search.get('from');
  const navigate = useNavigate();

  const [categories, setCategories] = useState<AdminCategory[] | null>(null);
  const [existing, setExisting] = useState<AdminPoll | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loaded, setLoaded] = useState(false);

  const [question, setQuestion] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [options, setOptions] = useState<Option[]>(blankOptions);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState('');
  const [status, setStatus] = useState<PollStatus>('draft');
  const [scheduleAt, setScheduleAt] = useState('');
  const [closesAt, setClosesAt] = useState('');
  const [featured, setFeatured] = useState(false);
  const [sponsored, setSponsored] = useState(false);
  const [sponsorName, setSponsorName] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [media, setMedia] = useState<PollMedia>(emptyMedia);
  const [captionsText, setCaptionsText] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [layout, setLayout] = useState<SlideLayout>('auto');
  const [format, setFormat] = useState<PollFormat>('choice');
  const [reveal, setReveal] = useState<RevealBlock[]>(emptyReveal.blocks);
  const [isTest, setIsTest] = useState(false);
  /** Made-up votes for a test poll, one per option, as typed. Empty means none. */
  const [simulated, setSimulated] = useState<string[]>([]);
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');
  const [optionUploading, setOptionUploading] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState<PollStatus | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const scheduleBox = useRef<HTMLDivElement>(null);

  // Bring the date picker into view when Schedule is tapped.
  useEffect(() => {
    if (showSchedule) scheduleBox.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [showSchedule]);

  const locked = !!editId && !!existing && existing.totalVotes > 0;

  /** Drops a field's validation message as soon as that field is edited. */
  const clearError = (...keys: string[]) =>
    setErrors((prev) => (keys.some((k) => k in prev) ? Object.fromEntries(Object.entries(prev).filter(([k]) => !keys.includes(k))) : prev));

  function fill(poll: AdminPoll, asCopy: boolean, images: string[] = []) {
    setQuestion(poll.question);
    setCategoryId(poll.categoryId);
    setOptions(poll.options.map((o, i) => (asCopy ? { text: o.text, imageUrl: images[i] || '' } : { id: o.id, text: o.text, imageUrl: images[i] || '' })));
    setImageUrl(poll.imageUrl);
    setPreview(poll.imageUrl);
    setFeatured(poll.featured);
    setSponsored(poll.sponsored);
    setSponsorName(poll.sponsorName);
    setClosesAt(asCopy ? '' : toLocalInput(poll.closesAt));
    setStatus(asCopy ? 'draft' : poll.status);
    setScheduleAt(asCopy ? '' : toLocalInput(poll.scheduledAt));
    setShowMore(poll.featured || poll.sponsored || (!asCopy && !!poll.closesAt));
  }

  function reset() {
    setQuestion('');
    setOptions(blankOptions());
    setImageUrl(null);
    setPreview(null);
    setScheduleAt('');
    setClosesAt('');
    setFeatured(false);
    setSponsored(false);
    setSponsorName('');
    setShowMore(false);
    setMedia(emptyMedia);
    setCaptionsText('');
    setShowSchedule(false);
    setBlocks([]);
    setLayout('auto');
    setFormat('choice');
    setReveal(emptyReveal.blocks);
    setIsTest(false);
    setSimulated([]);
    setPreviewSide('front');
    setErrors({});
    setSaveError('');
    setSaved(null);
  }

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    setLoadError('');
    const sourceId = editId ?? duplicateFrom;
    Promise.all([
      listCategories(),
      sourceId ? getPoll(sourceId) : Promise.resolve(null),
      sourceId ? getPollMedia(sourceId) : Promise.resolve(emptyMedia),
      sourceId ? getPollContent(sourceId) : Promise.resolve(emptyContent),
      sourceId ? getPollReveal(sourceId) : Promise.resolve(emptyReveal),
    ])
      .then(([cats, poll, m, content, after]) => {
        if (!alive) return;
        setCategories(cats.filter((c) => c.isActive || c.id === poll?.categoryId));
        if (sourceId && !poll) {
          setLoadError('This poll no longer exists.');
          return;
        }
        if (poll) {
          setExisting(editId ? poll : null);
          fill(poll, !editId, content.optionImages);
          setMedia(m);
          // Block ids only need to be unique within the poll, so a copy can keep them.
          setBlocks(content.blocks);
          setLayout(content.layout);
          setFormat(content.format);
          setReveal(after.blocks);
          setIsTest(after.isTest);
          setSimulated(after.simulated?.map(String) ?? []);
          setCaptionsText(captionsToText(m.captions));
        } else {
          setExisting(null);
          reset();
          // "Sponsored poll" in the create switcher opens the form with the label on.
          if (search.get('sponsored') === '1') {
            setSponsored(true);
            setShowMore(true);
          }
        }
        setLoaded(true);
      })
      .catch((err) => alive && setLoadError(friendlyError(err)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId, duplicateFrom]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setImageError('');
    setUploading(true);
    const local = URL.createObjectURL(file);
    setPreview(local);
    try {
      setImageUrl(await uploadPollImage(file));
    } catch (err) {
      setImageError(friendlyError(err));
      setPreview(imageUrl);
    } finally {
      setUploading(false);
      clearError('image');
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function pickOptionImage(i: number, file: File | undefined) {
    if (!file) return;
    setOptionUploading(i);
    clearError('options');
    try {
      const url = await uploadPollImage(file);
      setOptions((prev) => prev.map((o, j) => (j === i ? { ...o, imageUrl: url } : o)));
    } catch (err) {
      setErrors((prev) => ({ ...prev, options: friendlyError(err) }));
    } finally {
      setOptionUploading(null);
    }
  }

  /** The made-up votes as numbers, or null when there are none or they are incomplete. */
  function simulatedCounts(): number[] | null {
    const list = options.map((_, i) => (simulated[i] ?? '').trim());
    return isTest && list.every((x) => /^\d{1,7}$/.test(x)) ? list.map(Number) : null;
  }

  function validate(target: PollStatus): boolean {
    const e: Record<string, string> = {};
    const q = question.trim();
    const texts = options.map((o) => o.text.trim());
    if (q.length < 5) e.question = 'Write your question (at least 5 characters).';
    if (!categoryId) e.category = 'Choose a category.';
    if (texts.some((t) => !t)) e.options = 'Fill in every answer option, or remove the empty one.';
    else if (new Set(texts.map((t) => t.toLowerCase())).size !== texts.length) e.options = 'Two options are the same. Make each one different.';
    if (target === 'scheduled') {
      if (!scheduleAt) e.schedule = 'Pick the date and time to publish.';
      else if (new Date(scheduleAt).getTime() <= Date.now()) e.schedule = 'Pick a time in the future.';
    }
    if (closesAt && target !== 'draft' && target !== 'archived') {
      const start = target === 'scheduled' && scheduleAt ? new Date(scheduleAt).getTime() : Date.now();
      if (new Date(closesAt).getTime() <= start) e.closes = 'The closing time must be after the poll goes live.';
    }
    if (!e.options && format === 'yes_no' && options.length !== 2) e.options = 'A YES/NO poll needs exactly two options.';
    if (!e.options && format === 'image_choice' && options.some((o) => !o.imageUrl)) e.options = 'Add a picture for every option, or choose another format.';
    if (optionUploading !== null) e.options = 'An option picture is still uploading.';
    const problems = blockProblems(blocks);
    if (problems.length) e.blocks = problems.join(' ');
    const after = blockProblems(reveal, 'After-vote side, ');
    if (after.length) e.reveal = after.join(' ');
    if (isTest && simulated.some((x) => x.trim()) && !simulatedCounts()) e.simulated = 'Write a whole number for every option, or leave them all empty.';
    if (uploading) e.image = 'The photo is still uploading. Wait a moment and try again.';
    setErrors(e);
    if (e.closes || e.image) setShowMore(true);
    return Object.keys(e).length === 0;
  }

  async function save(target: PollStatus) {
    setSaveError('');
    if (!validate(target)) return;
    let captions;
    try {
      captions = media.audioUrl ? textToCaptions(captionsText) : [];
    } catch (err) {
      setSaveError(friendlyError(err));
      return;
    }
    setBusy(target);
    try {
      const scheduledIso = target === 'scheduled' ? fromLocalInput(scheduleAt) : null;
      const result = await savePoll({
        id: editId,
        question: question.trim(),
        categoryId,
        options: options.map((o) => ({ id: o.id, text: o.text.trim() })),
        imageUrl,
        status: target,
        scheduledAt: scheduledIso,
        closesAt: fromLocalInput(closesAt),
        featured,
        sponsored,
        sponsorName: sponsorName.trim(),
      });
      try {
        await savePollMedia(result.id, { ...media, captions, sponsorNote: sponsored ? media.sponsorNote : '' });
      } catch (err) {
        // The poll itself is saved; say so plainly rather than losing it.
        setSaveError('The poll was saved, but its story and media settings were not: ' + friendlyError(err) + ' Open the poll again to fix them.');
        return;
      }
      try {
        await savePollContent(result.id, { blocks, layout, format, optionImages: options.map((o) => o.imageUrl || '') });
      } catch (err) {
        setSaveError('The poll was saved, but its slide settings (format, layout, blocks or option pictures) were not: ' + friendlyError(err) + ' Open the poll again to fix them.');
        return;
      }
      try {
        await savePollReveal(result.id, { blocks: reveal, isTest, simulated: simulatedCounts() });
      } catch (err) {
        setSaveError('The poll was saved, but its after-vote side was not: ' + friendlyError(err) + ' Open the poll again to fix it.');
        return;
      }
      setSaved({ slug: result.slug, status: result.status, question: question.trim(), scheduledAt: scheduledIso });
    } catch (err) {
      setSaveError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <ErrorNote>{loadError}</ErrorNote>
        <Link to="/admin/polls" className={ghost}>Back to Manage Polls</Link>
      </div>
    );
  }
  if (!loaded || !categories) return <Loading what="the form" />;
  if (saved) {
    return (
      <SuccessScreen
        saved={saved}
        onAnother={() => {
          reset();
          navigate('/admin/create');
        }}
      />
    );
  }

  const setOption = (i: number, text: string) => {
    setOptions((prev) => prev.map((o, j) => (j === i ? { ...o, text } : o)));
    clearError('options');
  };
  const minDateTime = toLocalInput(new Date().toISOString());

  /** The slide as it will look, with no votes: built from the form, never sent anywhere. */
  const previewPoll = (): Poll => {
    const cat = categories.find((c) => c.id === categoryId);
    const list = options.map((o, i) => ({ id: `preview-${i}`, label: o.text.trim() || `Option ${i + 1}` }));
    const counted = (n: number[]) => buildResults(list, Object.fromEntries(list.map((o, i) => [o.id, n[i] ?? 0])), 'preview-0', 1);
    const made = simulatedCounts();
    const back = previewSide === 'back';
    return {
      id: 'preview',
      slug: 'preview',
      question: question.trim() || 'Your question appears here',
      category: cat?.slug ?? '',
      categoryName: cat?.name ?? '',
      options: options.map((o, i) => ({ id: `preview-${i}`, label: o.text.trim() || `Option ${i + 1}`, imageUrl: o.imageUrl || null })),
      contentBlocks: blocks,
      layout,
      format,
      closed: false,
      closesAt: null,
      featured,
      sponsored,
      sponsorName: sponsorName.trim() || null,
      imageUrl: preview,
      videoUrl: media.videoUrl || null,
      audioUrl: media.audioUrl || null,
      captions: [],
      contextText: media.contextText || null,
      sponsorNote: sponsored ? media.sponsorNote || null : null,
      isElection: media.isElection,
      allowVoteChange: media.allowVoteChange,
      totalVotes: 0,
      likeCount: 0,
      povCount: 0,
      liked: false,
      saved: false,
      hasPov: false,
      // The after-vote side is drawn as if the first option had been chosen, with no votes counted.
      myVote: back ? 'preview-0' : null,
      results: back ? counted([]) : null,
      reveal: back ? { blocks: reveal, simulated: made && counted(made), myPov: null, povs: [], insight: null } : null,
      isTest,
    };
  };

  return (
    <div className="pb-32 xl:grid xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-8">
      <div className="min-w-0">
      {!editId && !duplicateFrom && <CreateSwitcher current={sponsored ? 'sponsored' : 'poll'} />}
      <h1 className="text-2xl font-bold text-cocoa">{editId ? 'Edit poll' : duplicateFrom ? 'Duplicate poll' : 'Create poll'}</h1>

      {locked && existing && (
        <div className="mt-4 rounded-2xl border border-orange-200 bg-orange-50 p-4">
          <p className="text-base font-semibold text-orange-900">
            This poll has {formatCount(existing.totalVotes)} {existing.totalVotes === 1 ? 'vote' : 'votes'}, so the question and options are locked.
          </p>
          <p className="mt-1 text-sm text-orange-900/80">
            Changing the wording would change what people voted for. You can still change the category, photo, dates and labels below.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to={`/admin/create?from=${existing.id}`} className={small}><Copy size={16} /> Duplicate as a new poll</Link>
            {confirmReset ? (
              <>
                <button
                  type="button"
                  className={`${small} border-red-600 bg-red-600 text-white hover:bg-red-700`}
                  onClick={async () => {
                    try {
                      await resetVotes(existing.id);
                      setExisting({ ...existing, totalVotes: 0 });
                      setConfirmReset(false);
                    } catch (err) {
                      setSaveError(friendlyError(err));
                    }
                  }}
                >
                  Yes, delete all {formatCount(existing.totalVotes)} votes
                </button>
                <button type="button" className={small} onClick={() => setConfirmReset(false)}>Cancel</button>
              </>
            ) : (
              <button type="button" className={`${small} text-red-700`} onClick={() => setConfirmReset(true)}>Reset votes to edit wording</button>
            )}
          </div>
          {confirmReset && <p className="mt-2 text-sm font-medium text-red-700">This permanently deletes every vote on this poll. It cannot be undone.</p>}
        </div>
      )}

      <div className="mt-5 space-y-6">
        <div>
          <label className={label} htmlFor="question">Question</label>
          <textarea
            id="question"
            rows={2}
            maxLength={200}
            disabled={locked}
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              clearError('question');
            }}
            placeholder="Chai or coffee?"
            className={`${input} resize-none text-lg font-semibold`}
            aria-invalid={!!errors.question}
          />
          <div className="mt-1 flex justify-between text-sm">
            <span className="font-medium text-red-600">{errors.question}</span>
            <span className="text-stone-500">{question.length}/200</span>
          </div>
        </div>

        <div>
          <span className={label}>Format</span>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Format">
            {FORMATS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="radio"
                aria-checked={format === f.value}
                disabled={locked && f.value === 'image_choice' && options.some((o) => !o.imageUrl)}
                onClick={() => {
                  setFormat(f.value);
                  clearError('options');
                  if (f.value === 'yes_no' && !locked && options.length === 2 && options.every((o) => !o.text.trim())) {
                    setOptions([{ text: 'Yes' }, { text: 'No' }]);
                  }
                }}
                className={`rounded-xl border p-3 text-left disabled:opacity-50 ${format === f.value ? 'border-teal-700 bg-teal-50 ring-1 ring-teal-700' : 'border-stone-300 bg-white hover:bg-stone-50'}`}
              >
                <span className="block text-sm font-bold">{f.label}</span>
                <span className="block text-xs text-stone-500">{f.hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className={label}>Answer options</span>
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={i} className="flex gap-2">
                {format === 'image_choice' && (
                  <label className={`relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-stone-300 bg-stone-50 ${locked ? '' : 'cursor-pointer hover:border-teal-700'}`}>
                    {o.imageUrl ? <img src={o.imageUrl} alt="" className="h-full w-full object-cover" /> : <ImagePlus size={18} className="text-stone-500" />}
                    {optionUploading === i && <span className="absolute inset-0 grid place-items-center bg-white/80 text-[10px] font-bold">…</span>}
                    <span className="sr-only">{o.imageUrl ? `Replace picture for option ${i + 1}` : `Add picture for option ${i + 1}`}</span>
                    <input type="file" accept="image/*" className="sr-only" disabled={locked || optionUploading !== null} onChange={(e) => {
                      void pickOptionImage(i, e.target.files?.[0]);
                      e.target.value = '';
                    }} />
                  </label>
                )}
                <input
                  value={o.text}
                  maxLength={80}
                  disabled={locked}
                  onChange={(e) => setOption(i, e.target.value)}
                  placeholder={`Option ${i + 1}`}
                  aria-label={`Option ${i + 1}`}
                  className={input}
                />
                {!locked && options.length > 2 && (
                  <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => {
                      setOptions((prev) => prev.filter((_, j) => j !== i));
                      setSimulated((prev) => prev.filter((_, j) => j !== i));
                      clearError('options');
                    }} className={`${ghost} w-12 shrink-0 px-0`}>
                    <X size={20} />
                  </button>
                )}
              </div>
            ))}
          </div>
          {errors.options && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.options}</p>}
          {!locked && options.length < (format === 'yes_no' ? 2 : 4) && (
            <button type="button" onClick={() => setOptions((prev) => [...prev, { text: '' }])} className={`${small} mt-2`}>
              <Plus size={18} /> Add option
            </button>
          )}
        </div>

        <div>
          <span className={label}>Category</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Category">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={categoryId === c.id}
                onClick={() => {
                  setCategoryId(c.id);
                  clearError('category');
                }}
                className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${categoryId === c.id ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-300 bg-white text-stone-800 hover:bg-stone-100'}`}
              >
                {c.name}
              </button>
            ))}
          </div>
          {categories.length === 0 && <p className="text-sm text-stone-600">No categories yet. <Link to="/admin/categories" className="font-semibold text-teal-700">Add one</Link> first.</p>}
          {errors.category && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.category}</p>}
        </div>

        <div>
          <span className={label}>Photo (optional)</span>
          {preview ? (
            <div className="relative overflow-hidden rounded-2xl border border-stone-200 bg-stone-100">
              <img src={preview} alt="Poll photo preview" className="aspect-[16/9] w-full object-cover" />
              {uploading && <div className="absolute inset-0 grid place-items-center bg-white/70 text-base font-semibold text-stone-800">Uploading…</div>}
              {!uploading && (
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl(null);
                    setPreview(null);
                  }}
                  className="absolute right-2 top-2 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3 text-sm font-semibold text-stone-800 shadow"
                >
                  <Trash2 size={16} /> Remove
                </button>
              )}
            </div>
          ) : (
            <label className={`${ghost} w-full cursor-pointer border-dashed`}>
              <ImagePlus size={20} /> Add a photo from gallery or camera
              <input ref={fileInput} type="file" accept="image/*" className="sr-only" onChange={(e) => void pickImage(e.target.files?.[0])} />
            </label>
          )}
          {(imageError || errors.image) && <p className="mt-1.5 text-sm font-medium text-red-600">{imageError || errors.image}</p>}
          <p className="mt-1.5 text-sm text-stone-500">Use only photos you own or have permission to use.</p>
        </div>

        <div>
          <label className={label} htmlFor="layout">Slide layout</label>
          <select id="layout" value={layout} onChange={(e) => setLayout(e.target.value as SlideLayout)} className={input}>
            {LAYOUTS.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
          <p className="mt-1.5 text-sm text-stone-500">
            {LAYOUTS.find((l) => l.value === layout)?.hint} Shown as: <b>{LAYOUTS.find((l) => l.value === resolveLayout({ layout, imageUrl, videoUrl: media.videoUrl || null, audioUrl: media.audioUrl || null }))?.label}</b>.
          </p>
        </div>

        <div>
          <BlockEditor blocks={blocks} onChange={(b) => {
            setBlocks(b);
            clearError('blocks');
          }} />
          {errors.blocks && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.blocks}</p>}
          {blocks.length > 0 && media.contextText && (
            <p className="mt-1.5 text-sm text-stone-500">When a poll has blocks, the older “Context” field below is not shown. Move it into a Context block if you still want it.</p>
          )}
        </div>

        <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4">
          <BlockEditor side="back" blocks={reveal} onChange={(b) => {
            setReveal(b);
            setPreviewSide('back');
            clearError('reveal');
          }} />
          {errors.reveal && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.reveal}</p>}
        </div>

        <div className="rounded-2xl border border-dashed border-stone-400 bg-white p-4">
          {locked ? (
            <p className="text-sm text-stone-600">
              {isTest ? <b>This is test content.</b> : <b>This is real content.</b>} That cannot change while the poll has votes, so real and test votes never mix.
            </p>
          ) : (
            <Toggle checked={isTest} onChange={setIsTest} title="Test content" hint="Carries a Test label on the site. Can be hidden, reset or deleted together with all other test content." />
          )}
          {isTest && (
            <div className="mt-4">
              <p className={label}>Simulated result (optional)</p>
              <p className="-mt-1 mb-2 text-sm text-stone-500">Made-up votes to check how a full result looks. Always shown apart from real votes, with a “Simulated” label.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {options.map((o, i) => (
                  <label key={i} className="block text-sm text-stone-700">
                    <span className="mb-1 block truncate">{o.text.trim() || `Option ${i + 1}`}</span>
                    <input inputMode="numeric" className={input} value={simulated[i] ?? ''} placeholder="e.g. 120" onChange={(e) => {
                      const next = options.map((_, j) => (j === i ? e.target.value : simulated[j] ?? ''));
                      setSimulated(next);
                      clearError('simulated');
                    }} />
                  </label>
                ))}
              </div>
              {errors.simulated && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.simulated}</p>}
            </div>
          )}
        </div>

        {editId && (
          <div>
            <label className={label} htmlFor="status">Status</label>
            <select id="status" value={status} onChange={(e) => setStatus(e.target.value as PollStatus)} className={input}>
              <option value="draft">Draft (hidden)</option>
              <option value="published">Published</option>
              <option value="scheduled">Scheduled</option>
              <option value="archived">Archived (hidden)</option>
            </select>
          </div>
        )}

        {(showSchedule || (editId && status === 'scheduled')) && (
          <div ref={scheduleBox} className="rounded-2xl border border-teal-200 bg-teal-50 p-4">
            <label className={label} htmlFor="schedule">Publish automatically on</label>
            <input id="schedule" type="datetime-local" min={minDateTime} value={scheduleAt} onChange={(e) => {
              setScheduleAt(e.target.value);
              clearError('schedule');
            }} className={input} />
            {errors.schedule && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.schedule}</p>}
            <p className="mt-1.5 text-sm text-stone-600">Your local time. It publishes by itself; this page does not need to stay open.</p>
            {!editId && (
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={!!busy} onClick={() => void save('scheduled')} className={`${primary} flex-1`}>
                  <Clock size={20} /> {busy === 'scheduled' ? 'Scheduling…' : 'Schedule poll'}
                </button>
                <button type="button" onClick={() => setShowSchedule(false)} className={ghost}>Cancel</button>
              </div>
            )}
          </div>
        )}

        <PollMediaSection media={media} onChange={setMedia} captionsText={captionsText} onCaptionsText={setCaptionsText} sponsored={sponsored} locked={locked} />

        <div className="rounded-2xl border border-stone-200 bg-white">
          <button type="button" onClick={() => setShowMore(!showMore)} aria-expanded={showMore} className="flex min-h-12 w-full items-center justify-between px-4 text-base font-semibold text-stone-800">
            More options
            <span className="text-sm font-medium text-stone-500">{showMore ? 'Hide' : 'Closing time, featured, sponsored'}</span>
          </button>
          {showMore && (
            <div className="space-y-4 border-t border-stone-200 p-4">
              <div>
                <label className={label} htmlFor="closes">Close voting on (optional)</label>
                <div className="flex gap-2">
                  <input id="closes" type="datetime-local" min={minDateTime} value={closesAt} onChange={(e) => {
                    setClosesAt(e.target.value);
                    clearError('closes');
                  }} className={input} />
                  {closesAt && <button type="button" onClick={() => setClosesAt('')} className={ghost}>Clear</button>}
                </div>
                {errors.closes && <p className="mt-1.5 text-sm font-medium text-red-600">{errors.closes}</p>}
              </div>
              <Toggle checked={featured} onChange={setFeatured} title="Featured poll" hint="Shown first in the feed" />
              <Toggle checked={sponsored} onChange={setSponsored} title="Sponsored poll" hint="Voters see a clear Sponsored label" />
              {sponsored && (
                <div>
                  <label className={label} htmlFor="sponsor">Sponsor name (optional)</label>
                  <input id="sponsor" value={sponsorName} maxLength={60} onChange={(e) => setSponsorName(e.target.value)} placeholder="Shown as: Sponsored by …" className={input} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      </div>

      <aside className="mt-6 xl:mt-0">
        <div className="xl:sticky xl:top-4">
          <button type="button" onClick={() => setShowPreview(!showPreview)} aria-expanded={showPreview} className={`${ghost} w-full xl:hidden`}>
            <Eye size={18} /> {showPreview ? 'Hide preview' : 'Show preview'}
          </button>
          <div className={`${showPreview ? 'mt-3 block' : 'hidden'} xl:mt-0 xl:block`}>
            <SlidePreview side={previewSide} onSide={setPreviewSide}>
              <FeedCard
                side={previewSide}
                poll={previewPoll()}
                stage="on"
                onVote={async () => {}}
                onShare={() => {}}
                onGo={() => {}}
                onLike={async () => {}}
                onSave={async () => {}}
                onPov={() => {}}
                index={0}
                total={1}
              />
            </SlidePreview>
          </div>
        </div>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 md:left-60">
        <div className="mx-auto max-w-3xl md:px-4">
          {saveError && <div className="mb-2"><ErrorNote>{saveError}</ErrorNote></div>}
          {Object.keys(errors).length > 0 && !saveError && <p className="mb-2 text-sm font-medium text-red-600">Fix the highlighted fields above.</p>}
          {editId ? (
            <div className="flex gap-2">
              <Link to="/admin/polls" className={ghost}>Cancel</Link>
              <button type="button" disabled={!!busy} onClick={() => void save(status)} className={`${primary} flex-1`}>
                {busy ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" disabled={!!busy} onClick={() => void save('draft')} className={`${ghost} px-3 text-[15px]`}>
                {busy === 'draft' ? 'Saving…' : 'Save Draft'}
              </button>
              <button type="button" disabled={!!busy} onClick={() => setShowSchedule(true)} className={`${ghost} px-3 text-[15px]`}>
                Schedule
              </button>
              <button type="button" disabled={!!busy} onClick={() => void save('published')} className={`${primary} flex-1`}>
                {busy === 'published' ? 'Publishing…' : 'Publish Now'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
