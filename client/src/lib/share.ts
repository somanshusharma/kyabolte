import { brand, pollUrl, siteHost } from '../brand';
import type { Poll } from '../types';

const W = 1080;
const H = 1920;
// Tangerine and teal on cream. "white" is the main text colour, kept under its
// old name so the drawing code reads the same.
const C = {
  bg: '#FFF7EE',
  panel: '#FFFFFF',
  line: '#F0D9C6',
  muted: '#6B5346',
  white: '#1F1410',
  blue: '#FF5A1F',
  teal: '#0F766E',
  green: '#0F766E',
  orange: '#C2410C',
  bar: '#DDBFA6',
};

/** The card headline. Minority results are framed as interesting, not wrong. */
export function shareHeadline(poll: Poll): string {
  if (!poll.myVote) return "What's your answer?";
  const r = poll.results;
  if (!r || r.myPct === null || !r.position) return "I voted. Now it's your turn!";
  if (r.position === 'tied') return "Let's see if we think alike.";
  if (r.position === 'leading') return `${r.myPct}% agree with me!`;
  return r.myPct <= 25 ? "I'm in the minority!" : `Only ${r.myPct}% agree with my choice.`;
}

export function shareLine(poll: Poll): string {
  if (!poll.myVote) return 'Send this question to your friends.';
  return 'Share with your friends and compare.';
}

export function shareText(poll: Poll): string {
  const mine = poll.options.find((o) => o.id === poll.myVote)?.label;
  if (!mine) return `${poll.question}\nWhat's your answer?`;
  const r = poll.results;
  const stat = r && r.myPct !== null ? ` ${r.myPct}% of participating users agree with me.` : '';
  return `${poll.question}\nI chose: ${mine}.${stat}\nKya bolte? What's your answer?`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last.trimEnd()}…`;
    return kept;
  }
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Draws the 9:16 share card (story-sized, also fine in WhatsApp) and returns a PNG. */
export async function renderShareCard(poll: Poll): Promise<Blob> {
  await Promise.all([
    document.fonts.load('800 96px Sora'),
    document.fonts.load('700 48px Sora'),
    document.fonts.load('600 40px Inter'),
    document.fonts.load('500 40px Inter'),
  ]).catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot create the share image.');

  const display = (weight: number, size: number) => `${weight} ${size}px Sora, Inter, system-ui, sans-serif`;
  const body = (weight: number, size: number) => `${weight} ${size}px Inter, system-ui, sans-serif`;
  const M = 84;
  const r = poll.results;
  const hasNumbers = !!r && r.myPct !== null;
  const accent = !r || r.position !== 'trailing' ? C.green : C.orange;
  const chip = !r ? C.teal : accent;

  // Background: flat navy with two soft brand shapes.
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = C.blue;
  ctx.beginPath();
  ctx.arc(W + 60, 140, 420, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = C.teal;
  ctx.beginPath();
  ctx.arc(-80, H - 120, 380, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Brand mark: the "K" tile with its orange dot, then the two-tone wordmark.
  ctx.fillStyle = C.blue;
  roundRect(ctx, M, 96, 96, 96, 26);
  ctx.fill();
  ctx.fillStyle = C.white;
  ctx.font = display(800, 62);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('K', M + 46, 148);
  ctx.fillStyle = C.bg;
  ctx.beginPath();
  ctx.arc(M + 90, 186, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.teal;
  ctx.beginPath();
  ctx.arc(M + 90, 186, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = display(700, 50);
  ctx.fillStyle = C.white;
  ctx.fillText(brand.wordmark[0], M + 128, 146);
  ctx.fillStyle = C.orange;
  ctx.fillText(brand.wordmark[1], M + 128 + ctx.measureText(brand.wordmark[0]).width, 146);

  // Headline.
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = C.white;
  ctx.font = display(800, 100);
  let y = 380;
  for (const line of wrap(ctx, shareHeadline(poll), W - M * 2, 2)) {
    ctx.fillText(line, M, y);
    y += 116;
  }

  // The big number.
  if (hasNumbers) {
    ctx.fillStyle = accent;
    ctx.font = display(800, 250);
    ctx.fillText(`${r!.myPct}%`, M - 8, y + 200);
    ctx.fillStyle = C.muted;
    ctx.font = body(500, 42);
    ctx.fillText('of participating users chose the same answer', M, y + 270);
    y += 340;
  } else {
    ctx.fillStyle = C.muted;
    ctx.font = body(500, 44);
    ctx.fillText(poll.myVote ? 'Results are revealed when voting closes.' : 'Vote with one tap and see where you stand.', M, y + 20);
    y += 90;
  }

  // Question panel.
  ctx.font = display(700, 54);
  const qLines = wrap(ctx, poll.question, W - M * 2 - 96, 4);
  const mine = poll.options.find((o) => o.id === poll.myVote)?.label ?? '';
  const panelH = 48 + 44 + qLines.length * 68 + (mine ? 124 : 0) + 36;
  ctx.fillStyle = C.panel;
  roundRect(ctx, M, y, W - M * 2, panelH, 40);
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  let py = y + 76;
  ctx.fillStyle = C.muted;
  ctx.font = body(600, 28);
  ctx.fillText('THE QUESTION', M + 48, py);
  py += 72;
  ctx.fillStyle = C.white;
  ctx.font = display(700, 54);
  for (const line of qLines) {
    ctx.fillText(line, M + 48, py);
    py += 68;
  }
  if (mine) {
    py += 6;
    ctx.font = body(600, 40);
    const label = fitText(ctx, `I chose: ${mine}`, W - M * 2 - 150);
    const w = ctx.measureText(label).width + 56;
    ctx.fillStyle = chip === C.green ? 'rgba(15,118,110,0.14)' : chip === C.teal ? 'rgba(15,118,110,0.14)' : 'rgba(194,65,12,0.12)';
    roundRect(ctx, M + 48, py - 18, w, 76, 38);
    ctx.fill();
    ctx.fillStyle = chip;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, M + 76, py + 22);
    ctx.textBaseline = 'alphabetic';
  }
  y += panelH + 64;

  // Result bars.
  if (r) {
    const barW = W - M * 2;
    const footerTop = H - 250;
    const rowH = Math.min(112, (footerTop - y) / poll.options.length);
    poll.options.forEach((option, i) => {
      const res = r.options[i];
      const isMine = option.id === poll.myVote;
      const top = y + i * rowH;
      ctx.font = body(isMine ? 700 : 500, 36);
      ctx.fillStyle = isMine ? C.white : C.muted;
      ctx.fillText(fitText(ctx, option.label, barW - 140), M, top + 34);
      ctx.textAlign = 'right';
      ctx.font = display(700, 38);
      ctx.fillStyle = C.white;
      ctx.fillText(`${res.pct}%`, W - M, top + 34);
      ctx.textAlign = 'left';
      ctx.fillStyle = C.line;
      roundRect(ctx, M, top + 52, barW, 18, 9);
      ctx.fill();
      if (res.pct > 0) {
        ctx.fillStyle = isMine ? accent : C.bar;
        roundRect(ctx, M, top + 52, Math.max(18, (barW * res.pct) / 100), 18, 9);
        ctx.fill();
      }
    });
  }

  // No results to show yet: list the choices so friends can see what they are picking between.
  if (!r) {
    const rowH = Math.min(118, (H - 290 - y) / poll.options.length);
    poll.options.forEach((option, i) => {
      const top = y + i * rowH;
      const isMine = option.id === poll.myVote;
      ctx.strokeStyle = isMine ? C.teal : C.line;
      ctx.lineWidth = 3;
      roundRect(ctx, M, top, W - M * 2, rowH - 22, 28);
      ctx.stroke();
      ctx.fillStyle = C.white;
      ctx.font = body(600, 40);
      ctx.textBaseline = 'middle';
      ctx.fillText(fitText(ctx, option.label, W - M * 2 - 96), M + 44, top + (rowH - 22) / 2 + 2);
      ctx.textBaseline = 'alphabetic';
    });
  }

  // Footer with the link back.
  ctx.fillStyle = C.white;
  ctx.font = display(700, 46);
  ctx.fillText(poll.myVote ? "What's your answer?" : 'Kya bolte?', M, H - 176);
  ctx.fillStyle = C.orange;
  ctx.font = body(600, 36);
  ctx.fillText(fitText(ctx, `${siteHost()}/p/${poll.slug}`, W - M * 2), M, H - 120);
  ctx.fillStyle = C.muted;
  ctx.font = body(500, 28);
  ctx.fillText(brand.lockup, M, H - 68);
  if (r) {
    ctx.textAlign = 'right';
    ctx.font = body(400, 24);
    ctx.fillText(`${r.total.toLocaleString('en-IN')} ${r.total === 1 ? 'vote' : 'votes'} from participating users`, W - M, H - 68);
    ctx.textAlign = 'left';
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the share image.'))), 'image/png'),
  );
}

export const shareFile = (blob: Blob, poll: Poll) => new File([blob], `${brand.name.toLowerCase()}-${poll.slug}.png`, { type: 'image/png' });

export function canShareFiles(file: File): boolean {
  return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
}

export function whatsappUrl(poll: Poll): string {
  return `https://wa.me/?text=${encodeURIComponent(`${shareText(poll)}\n${pollUrl(poll.slug, true)}`)}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}
