import { Check, Copy, FileAudio, Film, ImagePlus, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { uploadPollImage } from '../lib/admin';
import { MEDIA_BUCKETS, deleteMedia, listMedia, uploadPollAudio, uploadPollVideo, type MediaBucket, type MediaFile } from '../lib/adminPlay';
import { copyText } from '../lib/share';
import { formatDateTime, friendlyError } from '../lib/util';
import { EmptyState, ErrorNote, Header, Loading, Panel, Retry, Segmented, small, useLoad } from './ui';

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Everything uploaded for slides: photos, video clips and audio stories.
 * Upload once, copy the link into any poll, prediction or block. Files are
 * public to view (that is how slides show them); only admins can list,
 * upload or delete them.
 */
export function MediaLibraryPage() {
  const [bucket, setBucket] = useState<MediaBucket>('poll-images');
  const files = useLoad(() => listMedia(bucket), [bucket]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const info = MEDIA_BUCKETS.find((b) => b.id === bucket)!;

  async function upload(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError('');
    try {
      if (bucket === 'poll-images') await uploadPollImage(f);
      else if (bucket === 'poll-media') await uploadPollVideo(f);
      else await uploadPollAudio(f);
      files.reload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
      if (picker.current) picker.current.value = '';
    }
  }

  async function remove(file: MediaFile) {
    if (!window.confirm('Delete this file? Any poll, prediction or block that uses it will show nothing in its place. This cannot be undone.')) return;
    setError('');
    try {
      await deleteMedia(file);
      files.reload();
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <div className="space-y-5">
      <Header title="Media Library" subtitle="Photos, video clips and audio stories for slides. Upload once and reuse the link anywhere." />
      <Segmented
        label="Media type"
        value={bucket}
        onChange={setBucket}
        options={MEDIA_BUCKETS.map((b) => ({ value: b.id, label: b.label }))}
      />
      <Panel
        title={info.label}
        hint={info.hint}
        action={
          <button type="button" disabled={busy} onClick={() => picker.current?.click()} className={small}>
            <Upload size={15} /> {busy ? 'Uploading…' : 'Upload'}
          </button>
        }
      >
        <input
          ref={picker}
          type="file"
          className="hidden"
          accept={bucket === 'poll-images' ? 'image/*' : bucket === 'poll-media' ? 'video/mp4,video/webm' : 'audio/*'}
          onChange={(e) => void upload(e.target.files?.[0])}
        />
        <p className="mb-3 text-sm text-stone-500">Use only files you own or have permission to use. Video plays muted and loops; add captions to audio in the poll editor.</p>
        <ErrorNote>{error}</ErrorNote>
        {files.error && <Retry error={files.error} onRetry={files.reload} />}
        {!files.data && !files.error && <Loading what="files" />}
        {files.data && files.data.length === 0 && (
          <EmptyState icon={bucket === 'poll-images' ? <ImagePlus size={20} /> : bucket === 'poll-media' ? <Film size={20} /> : <FileAudio size={20} />} title="Nothing uploaded yet">
            Upload a file here, or add one from the poll and prediction editors.
          </EmptyState>
        )}
        {files.data && files.data.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {files.data.map((f) => (
              <li key={f.path} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                <div className="grid aspect-video place-items-center bg-stone-100">
                  {bucket === 'poll-images' || f.type.startsWith('image/') ? (
                    <img src={f.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : f.type.startsWith('video/') ? (
                    <video src={f.url} muted preload="metadata" className="h-full w-full object-cover" />
                  ) : (
                    <audio controls preload="none" src={f.url} className="w-[92%]" />
                  )}
                </div>
                <div className="space-y-1.5 p-2">
                  <p className="text-xs text-stone-500">
                    {formatSize(f.size)}
                    {f.createdAt ? ` · ${formatDateTime(f.createdAt)}` : ''}
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        if (await copyText(f.url)) {
                          setCopied(f.path);
                          setTimeout(() => setCopied(''), 2000);
                        }
                      }}
                      className={`${small} min-h-9 flex-1 px-2 text-xs`}
                    >
                      {copied === f.path ? <Check size={14} /> : <Copy size={14} />} {copied === f.path ? 'Copied' : 'Copy link'}
                    </button>
                    <button type="button" aria-label="Delete file" onClick={() => void remove(f)} className={`${small} min-h-9 px-2 text-red-700`}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
