import { Bookmark, BookmarkCheck, ChevronDown, Heart, Info, Send, Users } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { formatCount, friendlyError } from '../lib/util';
import type { Poll, SlideLayout } from '../types';
import { AudioStory } from './AudioStory';
import { categoryIcon } from './CategoryArt';
import { ContentBlocks } from './slides/ContentBlocks';
import { PollOptions } from './slides/PollOptions';
import { SlideBack, TestChip } from './slides/SlideBack';
import { useFit } from './slides/useFit';

/** How close a slide is to the screen: on it, next to it, or further away. */
export type Stage = 'on' | 'near' | 'far';

interface Props {
  poll: Poll;
  onVote: (poll: Poll, optionId: string) => Promise<void>;
  onShare: (poll: Poll) => void;
  /** Goes to the slide with this position (the first slide is 0). */
  onGo: (index: number) => void;
  onLike: (poll: Poll) => Promise<void>;
  onSave: (poll: Poll) => Promise<void>;
  onPov: (poll: Poll) => void;
  index: number;
  total: number;
  /** Media plays only on the slide on screen, and video loads only next to it. */
  stage: Stage;
  /** Admin preview: which side to show. */
  side?: 'front' | 'back';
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

type Face = 'front' | 'turning' | 'back';
/** The turn takes 520 ms. This is the fallback when the browser skips the animation. */
const TURN_MS = 700;

const hasBack = (p: Poll) => !!p.results && !!p.reveal;

/**
 * One full-screen question. The first side is the question and its answers.
 * Voting turns the slide over to its second side: the result, and what the
 * admin added to explain it. A question already voted on opens on that side.
 */
export const FeedCard = memo(function FeedCard({ poll, onVote, onShare, onGo, onLike, onSave, onPov, index, total, stage, side }: Props) {
  const [face, setFace] = useState<Face>(() => (side ?? (hasBack(poll) ? 'back' : 'front')));
  const [justVoted, setJustVoted] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'like' | 'save' | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  /** Set at once, before React draws again, so a double tap cannot send two votes. */
  const sending = useRef(false);

  const { icon: Icon } = categoryIcon(poll.category);
  const hasVideo = !!poll.videoUrl && !videoFailed;
  const hasPhoto = !!poll.imageUrl && !imageFailed;
  const layout = resolveLayout({ ...poll, imageUrl: hasPhoto ? poll.imageUrl : null, videoUrl: hasVideo ? poll.videoUrl : null });
  const background = layout === 'audio' ? 'var(--color-lagoon)' : layout === 'photo' ? 'var(--color-cocoa)' : (backdrop[poll.category] ?? '#2A1A14');

  useEffect(() => {
    if (side) setFace(side);
  }, [side]);

  // A slide turned back to its question shows the result again once it has been scrolled away.
  const voted = hasBack(poll);
  useEffect(() => {
    if (stage === 'on' || side || !voted) return;
    setFace('back');
    setJustVoted(false);
  }, [stage, side, voted]);

  useEffect(() => {
    if (face !== 'turning') return;
    const timer = window.setTimeout(() => setFace('back'), TURN_MS);
    return () => window.clearTimeout(timer);
  }, [face]);

  async function vote(optionId: string) {
    if (sending.current || poll.closed || optionId === poll.myVote || (poll.myVote && !poll.allowVoteChange)) return;
    if (poll.myVote && poll.hasPov && !window.confirm('Changing your vote also removes the reason you shared. Change it?')) return;
    sending.current = true;
    setPending(optionId);
    setError('');
    try {
      await onVote(poll, optionId);
      setJustVoted(true);
      setFace('turning');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      sending.current = false;
      setPending(null);
    }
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
  const railButton = 'grid h-11 w-11 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65 disabled:opacity-60';
  const showBack = face !== 'front' && hasBack(poll);
  const turning = face === 'turning' && showBack;

  return (
    <article
      className={`relative h-full w-full overflow-hidden text-white lg:mx-auto lg:max-w-[440px] lg:rounded-[32px] ${turning ? 'flip' : ''}`}
      style={{ backgroundColor: turning ? 'var(--color-cocoa)' : background }}
      data-layout={layout}
      data-face={showBack ? face : 'front'}
    >
      <p className="sr-only" role="status">
        {justVoted && showBack ? 'Your vote is in. Showing the result.' : ''}
      </p>
      {(!showBack || turning) && (
        <div className={turning ? 'flip-front overflow-hidden' : 'absolute inset-0'} style={turning ? { backgroundColor: background } : undefined} aria-hidden={turning || undefined}>
          <Front
            poll={poll}
            layout={layout}
            Icon={Icon}
            photo={hasPhoto}
            video={hasVideo && layout === 'full'}
            stage={turning ? 'near' : stage}
            pending={pending}
            error={error}
            onVote={vote}
            onResult={() => {
              setJustVoted(false);
              setFace('turning');
            }}
            onImageError={() => setImageFailed(true)}
            onVideoError={() => setVideoFailed(true)}
          />
        </div>
      )}
      {showBack && (
        <div
          className={turning ? 'flip-back overflow-hidden' : 'absolute inset-0'}
          style={turning ? { backgroundColor: background } : undefined}
          onAnimationEnd={(e) => e.target === e.currentTarget && setFace('back')}
        >
          <SlideBack poll={poll} stamped={layout !== 'poster'} animate={justVoted} onQuestion={() => setFace('front')} onShare={() => onShare(poll)} onPov={() => onPov(poll)} />
        </div>
      )}

      <div className="absolute bottom-[84px] right-2.5 z-10 flex flex-col items-center gap-3 lg:bottom-8">
        <span className="rounded-full bg-black/45 px-2 py-1 text-[11px] font-semibold tabular-nums text-white" aria-label={`Question ${index + 1} of ${total}`}>
          {index + 1}/{total}
        </span>
        <span className={rail}>
          <button type="button" onClick={() => toggle('like')} disabled={busy === 'like'} aria-pressed={poll.liked} aria-label={poll.liked ? 'Unlike' : 'Like'} className={railButton}>
            <Heart size={21} className={poll.liked ? 'fill-[#FF5A5F] text-[#FF5A5F]' : ''} />
          </button>
          {poll.likeCount > 0 ? formatCount(poll.likeCount) : 'Like'}
        </span>
        <span className={rail}>
          <button type="button" onClick={() => toggle('save')} disabled={busy === 'save'} aria-pressed={poll.saved} aria-label={poll.saved ? 'Remove from saved' : 'Save'} className={railButton}>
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
          <button type="button" onClick={() => onGo(index + 1)} aria-label="Next question" className={railButton}>
            <ChevronDown size={23} />
          </button>
          Next
        </span>
      </div>
    </article>
  );
});

/** The question side: media, question, optional context, answers. */
function Front({
  poll,
  layout,
  Icon,
  photo,
  video,
  stage,
  pending,
  error,
  onVote,
  onResult,
  onImageError,
  onVideoError,
}: {
  poll: Poll;
  layout: Exclude<SlideLayout, 'auto'>;
  Icon: ReturnType<typeof categoryIcon>['icon'];
  photo: boolean;
  video: boolean;
  stage: Stage;
  pending: string | null;
  error: string;
  onVote: (optionId: string) => void;
  onResult: () => void;
  onImageError: () => void;
  onVideoError: () => void;
}) {
  const { ref, level } = useFit(`${poll.id}|${layout}`);
  const voted = !!poll.myVote;
  const canVote = !voted && !poll.closed;
  /** Some polls let people change their mind until voting closes. */
  const canChange = voted && poll.allowVoteChange && !poll.closed;
  const tight = level > 0;

  return (
    <>
      {video ? (
        <SlideVideo src={poll.videoUrl!} poster={photo ? poll.imageUrl : null} stage={stage} onError={onVideoError} />
      ) : layout === 'photo' ? (
        <>
          <img src={poll.imageUrl!} alt="" decoding="async" onError={onImageError} className={`absolute inset-x-0 top-0 w-full object-cover ${tight ? 'h-[42%]' : 'h-[55%]'}`} />
          <div aria-hidden className={`absolute inset-x-0 bg-gradient-to-b from-transparent to-cocoa ${tight ? 'top-[18%] h-[25%]' : 'top-[25%] h-[31%]'}`} />
        </>
      ) : layout === 'full' && photo ? (
        <img src={poll.imageUrl!} alt="" decoding="async" onError={onImageError} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <Icon aria-hidden size={layout === 'poster' ? 360 : 300} strokeWidth={0.9} className={`absolute text-white ${layout === 'poster' ? '-right-20 top-16 opacity-[0.10]' : '-right-16 top-24 opacity-[0.12]'}`} />
      )}
      {/* Scrim: keeps the logo and the question readable over any photo or video. */}
      <div
        aria-hidden
        className={`absolute inset-0 bg-gradient-to-b ${
          layout === 'full' && (photo || video) ? 'from-black/60 via-black/10 to-black/85' : layout === 'photo' ? 'from-black/55 via-transparent to-transparent' : 'from-black/30 via-transparent to-black/45'
        }`}
      />

      <div ref={ref} className={`no-scrollbar relative flex h-full flex-col overflow-y-auto px-5 pb-[76px] pr-[72px] lg:pb-7 ${tight ? 'pt-[118px] lg:pt-5' : 'pt-[128px] lg:pt-8'}`}>
        <div className="mt-auto">
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {poll.categoryName && <span className="rounded-full bg-[#FFF7EE] px-3 py-1.5 text-cocoa">{poll.categoryName}</span>}
            {poll.isTest && <TestChip />}
            {poll.featured && <span className="rounded-full bg-black/55 px-3 py-1.5 text-[#FFC83D]">Featured</span>}
            {poll.sponsored && <span className="rounded-full bg-[#FFC83D] px-3 py-1.5 text-cocoa">Sponsored{poll.sponsorName ? ` · ${poll.sponsorName}` : ''}</span>}
          </div>

          {layout === 'poster' ? (
            <h2 className={`font-display font-extrabold tracking-tight text-cream ${tight ? 'mt-3 text-[24px] leading-[1.12]' : 'mt-4 text-[34px] leading-[1.06] sm:text-[40px]'}`}>
              {poll.question}
              {!tight && <span aria-hidden className="mt-3 block h-1.5 w-16 rounded-full bg-sun" />}
            </h2>
          ) : (
            <h2 className={`stamp rounded-md font-display font-extrabold tracking-tight ${tight ? 'mt-3 px-3 py-2 text-[20px] leading-[1.15]' : 'mt-4 px-4 py-2.5 text-[26px] leading-[1.12] sm:text-[30px]'}`}>
              {poll.question}
            </h2>
          )}

          <ContentBlocks blocks={poll.contentBlocks} legacyContext={poll.contextText} collapsed={level > 1} />

          {poll.audioUrl && <AudioStory pollId={poll.id} src={poll.audioUrl} captions={poll.captions} active={stage === 'on'} small={level > 1} />}

          {/* The result lives on the other side: here the answers never show numbers. */}
          <PollOptions poll={poll} tight={tight} pending={pending} canVote={canVote} canChange={canChange} onVote={onVote} onChange={onVote} />

          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-black/70 px-3 py-2 text-sm font-medium text-[#FFC83D]">
              {error}
            </p>
          )}

          {hasBack(poll) ? (
            <button type="button" onClick={onResult} className="mt-3 flex min-h-11 w-full items-center justify-center rounded-full bg-brand-500 px-4 text-sm font-bold text-cocoa hover:bg-brand-600">
              See the result
            </button>
          ) : level > 1 ? null : (
            <p className={`flex items-center gap-2 text-sm font-medium text-white/90 ${tight ? 'mt-2.5' : 'mt-4'}`}>
              <Users size={16} aria-hidden />
              {poll.totalVotes > 0 ? `${formatCount(poll.totalVotes)} ${poll.totalVotes === 1 ? 'person has' : 'people have'} voted · vote to see results` : 'Be the first to vote'}
            </p>
          )}

          {(poll.isElection || (poll.sponsored && poll.sponsorNote)) && (
            <div className="mt-2.5 flex flex-col gap-1.5 text-xs leading-relaxed text-white/80">
              {poll.sponsored && poll.sponsorNote && (
                <p className="flex gap-1.5">
                  <Info size={13} className="mt-0.5 shrink-0" />
                  <span>{poll.sponsorNote} The sponsor cannot see who voted or change the results.</span>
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
        </div>
      </div>
    </>
  );
}

/**
 * The background video: muted, playing only on the slide on screen. The
 * neighbours load just enough to start at once; anything further away has
 * only its still picture, so clips never pile up in memory.
 */
function SlideVideo({ src, poster, stage, onError }: { src: string; poster: string | null; stage: Stage; onError: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (stage !== 'on') {
      el.pause();
      return;
    }
    const sync = () => (document.visibilityState === 'hidden' ? el.pause() : void el.play().catch(() => {}));
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [stage]);

  if (stage === 'far') return poster ? <img src={poster} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" /> : null;
  return (
    <video
      ref={video}
      src={src}
      poster={poster ?? undefined}
      muted
      loop
      playsInline
      disablePictureInPicture
      preload={stage === 'on' ? 'auto' : 'metadata'}
      aria-hidden
      onError={onError}
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}
