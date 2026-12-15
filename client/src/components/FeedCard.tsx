import { Bookmark, BookmarkCheck, Check, ChevronDown, Heart, Info, MessageSquareQuote, Send, Users, Vote } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatCount, friendlyError } from '../lib/util';
import type { Poll, SlideLayout } from '../types';
import { AudioStory } from './AudioStory';
import { categoryIcon } from './CategoryArt';
import { ContentBlocks } from './slides/ContentBlocks';
import { PollOptions } from './slides/PollOptions';

interface Props {
  poll: Poll;
  onVote: (poll: Poll, optionId: string) => Promise<void>;
  onShare: (poll: Poll) => void;
  onNext: () => void;
  onLike: (poll: Poll) => Promise<void>;
  onSave: (poll: Poll) => Promise<void>;
  onPov: (poll: Poll) => void;
  progress: { index: number; total: number };
  /** True while this card is the one on screen: media plays only then. */
  active: boolean;
}

/** Backdrop colour per category, used when a poll has no photo. Each is dark enough for white text. */
const backdrop: Record<string, string> = {
  sports: '#0F766E',
  entertainment: '#B93C0B',
  relationships: '#134E4A',
  gaming: '#2A1A14',
  tech: '#0F766E',
  career: '#2A1A14',
  food: '#B93C0B',
  trending: '#9A3412',
};

/**
 * The layout a slide is drawn with. 'auto' follows the media: a video fills
 * the screen, a photo sits on top, an audio story gets its own look, and a
 * question with no media becomes a text poster. A layout that needs media the
 * poll does not have falls back to the poster.
 */
export function resolveLayout(poll: Pick<Poll, 'layout' | 'videoUrl' | 'imageUrl' | 'audioUrl'>): Exclude<SlideLayout, 'auto'> {
  if (poll.layout === 'full') return 'full';
  if (poll.layout === 'photo') return poll.imageUrl ? 'photo' : 'poster';
  if (poll.layout === 'audio') return 'audio';
  if (poll.layout === 'poster') return 'poster';
  if (poll.videoUrl) return 'full';
  if (poll.imageUrl) return 'photo';
  if (poll.audioUrl) return 'audio';
  return 'poster';
}

function verdict(poll: Poll): { text: string; color: string } | null {
  const r = poll.results;
  if (!r || r.myPct === null || !r.position) return null;
  if (r.position === 'tied') return { text: "It's neck and neck!", color: '#FFFFFF' };
  if (r.position === 'leading') return { text: r.myPct > 50 ? 'Most people agree with you.' : 'You picked the top answer.', color: '#7DE3D4' };
  return { text: r.myPct <= 25 ? "Interesting! You're in the minority." : 'You see it differently.', color: '#FFC83D' };
}

/**
 * One full-screen question in the feed: the poll's video, photo or category
 * colour fills the screen, with the question, answers and actions over it.
 */
export function FeedCard({ poll, onVote, onShare, onNext, onLike, onSave, onPov, progress, active }: Props) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [busy, setBusy] = useState<'like' | 'save' | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  const r = poll.results;
  const voted = !!poll.myVote;
  const canVote = !voted && !poll.closed;
  /** Some polls let people change their mind until voting closes. */
  const canChange = voted && poll.allowVoteChange && !poll.closed;
  const outcome = verdict(poll);
  const hasVideo = !!poll.videoUrl && !videoFailed;
  const hasPhoto = !!poll.imageUrl && !imageFailed;
  const { icon: Icon } = categoryIcon(poll.category);
  const myLabel = poll.options.find((o) => o.id === poll.myVote)?.label;
  const layout = resolveLayout({ ...poll, imageUrl: hasPhoto ? poll.imageUrl : null, videoUrl: hasVideo ? poll.videoUrl : null });
  const showVideo = hasVideo && layout === 'full';
  const background = layout === 'audio' ? 'var(--color-lagoon)' : layout === 'photo' ? 'var(--color-cocoa)' : (backdrop[poll.category] ?? '#2A1A14');

  // The background video is muted, and plays only while the card is on screen.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (active) el.play().catch(() => {});
    else el.pause();
  }, [active, showVideo]);

  async function vote(optionId: string, changing = false) {
    if ((!canVote && !changing) || pending) return;
    setPending(optionId);
    setError('');
    try {
      await onVote(poll, optionId);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPending(null);
    }
  }

  async function change(optionId: string) {
    if (!canChange || pending || optionId === poll.myVote) return;
    if (poll.hasPov && !window.confirm('Changing your vote also removes the reason you shared. Change it?')) return;
    await vote(optionId, true);
  }

  async function toggle(kind: 'like' | 'save') {
    if (busy) return;
    setBusy(kind);
    setError('');
    try {
      await (kind === 'like' ? onLike(poll) : onSave(poll));
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  const rail = 'flex flex-col items-center gap-1 text-[11px] font-semibold text-white';
  const railButton = 'grid h-11 w-11 place-items-center rounded-full bg-black/40 text-white backdrop-blur hover:bg-black/60 disabled:opacity-60';

  return (
    <article
      className="relative h-full w-full overflow-hidden text-white lg:mx-auto lg:max-w-[440px] lg:rounded-[32px]"
      style={{ backgroundColor: background }}
      data-layout={layout}
    >
      {showVideo ? (
        <video
          ref={video}
          src={poll.videoUrl!}
          poster={poll.imageUrl ?? undefined}
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden
          onError={() => setVideoFailed(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : layout === 'photo' ? (
        <>
          <img src={poll.imageUrl!} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} className="absolute inset-x-0 top-0 h-[55%] w-full object-cover" />
          <div aria-hidden className="absolute inset-x-0 top-[25%] h-[31%] bg-gradient-to-b from-transparent to-cocoa" />
        </>
      ) : layout === 'full' && hasPhoto ? (
        <img src={poll.imageUrl!} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <Icon aria-hidden size={layout === 'poster' ? 360 : 300} strokeWidth={0.9} className={`absolute text-white ${layout === 'poster' ? '-right-20 top-16 opacity-[0.10]' : '-right-16 top-24 opacity-[0.12]'}`} />
      )}
      {/* Scrim: keeps the logo and the question readable over any photo or video. */}
      <div
        aria-hidden
        className={`absolute inset-0 bg-gradient-to-b ${
          layout === 'full' && (hasPhoto || showVideo) ? 'from-black/60 via-black/10 to-black/85' : layout === 'photo' ? 'from-black/55 via-transparent to-transparent' : 'from-black/30 via-transparent to-black/45'
        }`}
      />

      <div className="no-scrollbar relative flex h-full flex-col overflow-y-auto px-5 pb-[84px] pr-[72px] pt-[128px] lg:pb-7 lg:pt-8">
        <div className="mt-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {poll.categoryName && <span className="rounded-full bg-[#FFF7EE] px-3 py-1.5 text-cocoa">{poll.categoryName}</span>}
            {poll.featured && <span className="rounded-full bg-black/45 px-3 py-1.5 text-[#FFC83D] backdrop-blur">Featured</span>}
            {poll.sponsored && (
              <span className="rounded-full bg-[#FFC83D] px-3 py-1.5 text-cocoa">Sponsored{poll.sponsorName ? ` · ${poll.sponsorName}` : ''}</span>
            )}
          </div>

          {layout === 'poster' ? (
            <h2 className="mt-4 font-display text-[34px] font-extrabold leading-[1.06] tracking-tight text-cream sm:text-[40px]">
              {poll.question}
              <span aria-hidden className="mt-3 block h-1.5 w-16 rounded-full bg-sun" />
            </h2>
          ) : (
            <h2 className={`stamp mt-4 rounded-md px-4 py-2.5 font-display text-[26px] font-extrabold leading-[1.12] tracking-tight sm:text-[30px] ${active ? 'animate-stamp' : ''}`}>
              {poll.question}
            </h2>
          )}

          <ContentBlocks blocks={poll.contentBlocks} legacyContext={poll.contextText} />

          {poll.audioUrl && <AudioStory pollId={poll.id} src={poll.audioUrl} captions={poll.captions} active={active} />}

          <PollOptions
            poll={poll}
            pending={pending}
            canVote={canVote}
            canChange={canChange}
            onVote={(id) => void vote(id)}
            onChange={(id) => void change(id)}
          />

          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-black/55 px-3 py-2 text-sm font-medium text-[#FFC83D]">
              {error}
            </p>
          )}

          {!r && (
            <p className="mt-4 flex items-center gap-2 text-sm font-medium text-white/90">
              <Users size={16} />
              {voted
                ? `Your vote is in. Results are revealed when voting closes.`
                : poll.closed
                  ? 'Voting has closed for this question.'
                  : poll.totalVotes > 0
                    ? `${formatCount(poll.totalVotes)} ${poll.totalVotes === 1 ? 'person has' : 'people have'} voted · vote to see results`
                    : 'Be the first to vote'}
            </p>
          )}

          {r && (
            <div className="mt-4 animate-rise rounded-2xl bg-black/50 p-3.5 backdrop-blur">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-display text-[17px] font-bold" style={{ color: outcome?.color ?? '#FFFFFF' }}>
                  {outcome?.text ?? (poll.closed ? 'Voting closed' : 'Results so far')}
                </p>
                <p className="shrink-0 text-xs text-white/80">
                  {formatCount(r.total)} {r.total === 1 ? 'participant' : 'participants'}
                </p>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-white/90">{r.summary}</p>
              {voted && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-white/75">
                  <Vote size={13} />
                  {canChange ? 'You voted. Tap another answer to change your vote.' : 'You voted. Your vote is final.'}
                </p>
              )}
            </div>
          )}

          {(poll.isElection || (poll.sponsored && poll.sponsorNote)) && (
            <div className="mt-3 flex flex-col gap-1.5 text-xs leading-relaxed text-white/80">
              {poll.sponsored && poll.sponsorNote && (
                <p className="flex gap-1.5">
                  <Info size={13} className="mt-0.5 shrink-0" />
                  <span>
                    {poll.sponsorNote} The sponsor cannot see who voted or change the results.
                  </span>
                </p>
              )}
              {poll.isElection && (
                <p className="flex gap-1.5">
                  <Info size={13} className="mt-0.5 shrink-0" />
                  <span>An opinion poll of people using KyaBolte, not an exit poll or a prediction of any election result.</span>
                </p>
              )}
            </div>
          )}

          {voted && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onPov(poll)}
                className="flex items-center justify-center gap-2 rounded-full bg-white/90 px-3 py-3 text-[14px] font-bold text-cocoa hover:bg-white"
              >
                <MessageSquareQuote size={17} /> {poll.hasPov ? 'Why people chose' : `Why “${myLabel && myLabel.length < 14 ? myLabel : 'this'}”?`}
              </button>
              <button
                type="button"
                onClick={() => onShare(poll)}
                className="flex items-center justify-center gap-2 rounded-full bg-brand-500 px-3 py-3 text-[14px] font-bold text-cocoa hover:bg-brand-600"
              >
                <Send size={17} /> Share result
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-[92px] right-2.5 z-10 flex flex-col items-center gap-3 lg:bottom-8">
        <span className="rounded-full bg-black/40 px-2 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur" aria-label={`Question ${progress.index} of ${progress.total}`}>
          {progress.index}/{progress.total}
        </span>
        <span className={rail}>
          <button
            type="button"
            onClick={() => toggle('like')}
            disabled={busy === 'like'}
            aria-pressed={poll.liked}
            aria-label={poll.liked ? 'Unlike' : 'Like'}
            className={railButton}
          >
            <Heart size={21} className={poll.liked ? 'fill-[#FF5A5F] text-[#FF5A5F]' : ''} />
          </button>
          {poll.likeCount > 0 ? formatCount(poll.likeCount) : 'Like'}
        </span>
        <span className={rail}>
          <button type="button" onClick={() => onPov(poll)} aria-label="Why people chose" className={railButton}>
            <MessageSquareQuote size={20} />
          </button>
          {poll.povCount > 0 ? formatCount(poll.povCount) : 'Why'}
        </span>
        <span className={rail}>
          <button
            type="button"
            onClick={() => toggle('save')}
            disabled={busy === 'save'}
            aria-pressed={poll.saved}
            aria-label={poll.saved ? 'Remove from saved' : 'Save'}
            className={railButton}
          >
            {poll.saved ? <BookmarkCheck size={20} className="text-[#FFC83D]" /> : <Bookmark size={20} />}
          </button>
          {poll.saved ? 'Saved' : 'Save'}
        </span>
        <span className={rail}>
          <button type="button" onClick={() => onShare(poll)} aria-label="Share this question" className={railButton}>
            <Send size={20} />
          </button>
          Share
        </span>
        <span className={rail}>
          <button type="button" onClick={onNext} aria-label="Next question" className={railButton}>
            <ChevronDown size={23} />
          </button>
          Next
        </span>
      </div>
    </article>
  );
}
