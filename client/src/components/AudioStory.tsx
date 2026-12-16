import { Captions, CaptionsOff, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { track } from '../lib/track';
import type { Caption } from '../types';

/** Only one story plays at a time across the whole page. */
let playing: HTMLAudioElement | null = null;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * The poll's short audio story. It never starts by itself: the person presses
 * play. It pauses when the poll scrolls away (`active` turns false), when
 * another story starts, or when the tab is hidden.
 */
export function AudioStory({ pollId, src, captions, active, small = false }: { pollId: string; src: string; captions: Caption[]; active: boolean; /** Smaller captions, for slides short of room. */ small?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const counted = useRef(false);

  useEffect(() => {
    if (!active) audio.current?.pause();
  }, [active]);

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && audio.current?.pause();
    document.addEventListener('visibilitychange', onHide);
    const el = audio.current;
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      el?.pause();
      if (playing === el) playing = null;
    };
  }, []);

  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (playing && playing !== el) playing.pause();
    playing = el;
    try {
      await el.play();
      if (!counted.current) {
        counted.current = true;
        track('audio_played', pollId);
      }
    } catch {
      setFailed(true);
    }
  }

  // The line being spoken, or the last one during a pause. Before playing it previews the first line.
  const caption = captions.filter((c) => time >= c.start).at(-1)?.text ?? captions[0]?.text;
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  const button = 'grid h-9 w-9 shrink-0 place-items-center rounded-full text-white hover:bg-white/15';

  if (failed)
    return (
      <div className="mt-3">
        <p className="flex h-11 items-center rounded-full bg-black/55 px-4 text-xs text-white/85">The audio could not be played on this device.</p>
        {/* The words are still worth reading, and the slide keeps its height. */}
        {captions.length > 0 && <p className={`flex items-center justify-center rounded-lg bg-black/55 px-3 text-center font-medium leading-snug ${small ? 'mt-1.5 min-h-[40px] py-1 text-xs' : 'mt-2 min-h-[50px] py-1.5 text-sm'}`}><span className="line-clamp-2">{caption}</span></p>}
      </div>
    );

  return (
    <div className="mt-3">
      <div className="flex h-11 items-center gap-1 rounded-full bg-black/55 pl-1 pr-2">
        <button type="button" onClick={toggle} aria-label={isPlaying ? 'Pause audio story' : 'Play audio story'} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-cocoa">
          {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="translate-x-px" />}
        </button>
        <span className="ml-1.5 text-xs font-semibold">Audio story</span>
        <div
          className="mx-2 h-1.5 flex-1 overflow-hidden rounded-full bg-white/25"
          role="progressbar"
          aria-label="Audio progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          <div className="h-full rounded-full bg-[#FFC83D]" style={{ width: `${pct}%` }} />
        </div>
        <span className="w-9 text-right text-[11px] tabular-nums text-white/85">{clock(duration ? duration - time : 0)}</span>
        {captions.length > 0 && (
          <button type="button" onClick={() => setShowCaptions((v) => !v)} aria-label={showCaptions ? 'Hide captions' : 'Show captions'} aria-pressed={showCaptions} className={button}>
            {showCaptions ? <Captions size={17} /> : <CaptionsOff size={17} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (audio.current) audio.current.muted = !muted;
            setMuted(!muted);
          }}
          aria-label={muted ? 'Unmute' : 'Mute'}
          aria-pressed={muted}
          className={button}
        >
          {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        </button>
      </div>
      {showCaptions && caption && (
        // Two lines are always reserved, so captions never move the slide while they change.
        <p aria-live={isPlaying ? 'polite' : 'off'} className={`flex items-center justify-center rounded-lg bg-black/65 px-3 text-center font-medium leading-snug ${small ? 'mt-1.5 min-h-[40px] py-1 text-xs' : 'mt-2 min-h-[50px] py-1.5 text-sm'}`}>
          <span className="line-clamp-2">{caption}</span>
        </p>
      )}
      <audio
        ref={audio}
        src={src}
        preload={active ? 'metadata' : 'none'}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setTime(0);
          track('audio_completed', pollId);
        }}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
