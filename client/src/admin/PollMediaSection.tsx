import { Film, Music, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { uploadPollAudio, uploadPollVideo, type PollMedia } from '../lib/adminPlay';
import { friendlyError } from '../lib/util';
import { ErrorNote, Toggle, ghost, input, label } from './ui';

/** Story, media and voting rules for a poll. Saved together with the poll. */
export function PollMediaSection({
  media,
  onChange,
  captionsText,
  onCaptionsText,
  sponsored,
  locked,
}: {
  media: PollMedia;
  onChange: (m: PollMedia) => void;
  captionsText: string;
  onCaptionsText: (t: string) => void;
  sponsored: boolean;
  locked: boolean;
}) {
  const [open, setOpen] = useState(!!(media.audioUrl || media.videoUrl || media.contextText || media.allowVoteChange || media.isElection));
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const videoFile = useRef<HTMLInputElement>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState('');

  async function pickVideo(f: File | undefined) {
    if (!f) return;
    setVideoBusy(true);
    setVideoError('');
    try {
      set({ videoUrl: await uploadPollVideo(f) });
    } catch (err) {
      setVideoError(friendlyError(err));
    } finally {
      setVideoBusy(false);
      if (videoFile.current) videoFile.current.value = '';
    }
  }
  const set = (patch: Partial<PollMedia>) => onChange({ ...media, ...patch });

  async function pick(f: File | undefined) {
    if (!f) return;
    setUploading(true);
    setError('');
    try {
      set({ audioUrl: await uploadPollAudio(f) });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setUploading(false);
      if (file.current) file.current.value = '';
    }
  }

  return (
    <div className="rounded-2xl border border-stone-200 bg-white">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-12 w-full items-center justify-between px-4 text-base font-semibold text-stone-800">
        Story, media and voting rules
        <span className="text-sm font-medium text-stone-500">{open ? 'Hide' : 'Audio story, video, context'}</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-stone-200 p-4">
          <div>
            <p className={label}>Audio story (15–20 seconds)</p>
            <p className="mb-2 text-sm text-stone-500">Plays only when a voter taps play. Never autoplays with sound.</p>
            {media.audioUrl ? (
              <div className="flex flex-wrap items-center gap-2">
                <audio controls preload="none" src={media.audioUrl} className="h-10 max-w-full" />
                <button type="button" onClick={() => set({ audioUrl: '' })} className={ghost}>
                  <Trash2 size={16} /> Remove
                </button>
              </div>
            ) : (
              <button type="button" disabled={uploading} onClick={() => file.current?.click()} className={ghost}>
                <Music size={18} /> {uploading ? 'Uploading…' : 'Upload audio'}
              </button>
            )}
            <input ref={file} type="file" accept="audio/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
            <ErrorNote>{error}</ErrorNote>
          </div>

          {media.audioUrl && (
            <div>
              <label className={label} htmlFor="captions">Captions</label>
              <textarea
                id="captions"
                rows={5}
                value={captionsText}
                onChange={(e) => onCaptionsText(e.target.value)}
                placeholder={'0:00 Bengaluru traffic adds 2 hours to many commutes.\n0:06 Some companies now pay for office shuttles.\n0:12 So what would you choose?'}
                className={`${input} font-mono text-sm`}
              />
              <p className="mt-1 text-sm text-stone-500">One line per caption: start time, a space, then the words. Each line shows until the next one starts. Captions are needed for people who cannot listen.</p>
            </div>
          )}

          <div>
            <label className={label} htmlFor="video">Background video URL (optional)</label>
            <div className="flex gap-2">
              <input id="video" type="url" value={media.videoUrl} onChange={(e) => set({ videoUrl: e.target.value })} placeholder="https://…/clip.mp4" className={input} />
              <button type="button" disabled={videoBusy} onClick={() => videoFile.current?.click()} className={`${ghost} shrink-0`}>
                <Film size={18} /> {videoBusy ? 'Uploading…' : 'Upload clip'}
              </button>
            </div>
            <input ref={videoFile} type="file" accept="video/mp4,video/webm" className="hidden" onChange={(e) => void pickVideo(e.target.files?.[0])} />
            <ErrorNote>{videoError}</ErrorNote>
            <p className="mt-1 text-sm text-stone-500">A short, muted MP4 or WebM (up to 50 MB) that loops behind the question while it is on screen. Use a file you have the rights to.</p>
          </div>

          <div>
            <label className={label} htmlFor="context">Context (optional)</label>
            <textarea id="context" rows={2} maxLength={400} value={media.contextText} onChange={(e) => set({ contextText: e.target.value })} placeholder="One or two neutral sentences of background." className={input} />
          </div>

          {sponsored && (
            <div>
              <label className={label} htmlFor="sponsor-note">Sponsor disclosure (optional)</label>
              <input id="sponsor-note" maxLength={200} value={media.sponsorNote} onChange={(e) => set({ sponsorNote: e.target.value })} placeholder="e.g. This question is sponsored by … to understand commuter habits." className={input} />
            </div>
          )}

          <Toggle
            checked={media.allowVoteChange}
            onChange={(v) => set({ allowVoteChange: v })}
            title="Let voters change their answer"
            hint={locked ? 'Applies from now on. Changing a vote removes that voter’s written reason.' : 'Off by default: each vote is final.'}
          />
          <Toggle checked={media.isElection} onChange={(v) => set({ isElection: v })} title="Election question" hint="Shows a notice that this is an opinion poll of KyaBolte users, not an exit poll or forecast." />
        </div>
      )}
    </div>
  );
}
