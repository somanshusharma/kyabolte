// Turns content.mjs into demo-seed.sql. Run from anywhere:
//   node supabase/demo/build-demo.mjs
// Voice polls also need make-voice.ps1 (Windows); it reads voice-scripts.json,
// which this script writes, and saves the caption timings used here.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import * as c from './content.mjs';

// Where the voice clips are served from. Change this after uploading them to storage.
const VOICE_BASE = process.env.DEMO_VOICE_BASE ?? 'http://localhost:5173/demo-media/voice/';

const here = (f) => new URL(f, import.meta.url);
const voiceId = (i) => `v${String(i + 1).padStart(2, '0')}`;
writeFileSync(here('voice-scripts.json'), JSON.stringify(c.audioPolls.map((a, i) => ({ file: voiceId(i), lines: a[3] })), null, 1));
if (!existsSync(here('voice-captions.json'))) {
  console.error('voice-captions.json is missing: run make-voice.ps1 first.');
  process.exit(1);
}
const captions = JSON.parse(readFileSync(here('voice-captions.json'), 'utf8'));

// One item per line, fields split by "|" and lists by ";". Refuse text that would break that.
const field = (v) => {
  if (/[|\n]|\$demo\$/.test(String(v))) throw new Error(`Unsupported character in: ${v}`);
  return String(v);
};
const list = (a) =>
  a.map((v) => {
    if (/;/.test(String(v))) throw new Error(`";" in list item: ${v}`);
    return field(v);
  }).join(';');
const line = (...f) => f.map(field).join('|');

const polls = [
  ...c.textPolls.map(([cat, q, o]) => line('text', cat, q, list(o))),
  ...c.imagePolls.map(([cat, q, o]) => line('photo', cat, q, list(o))),
  ...c.videoPolls.map(([cat, q, o]) => line('video', cat, q, list(o))),
  ...c.audioPolls.map(([cat, q, o], i) => line('voice', cat, q, list(o), list(captions[voiceId(i)].map((x) => `${x.start},${x.end},${x.text}`)))),
  ...c.yesNoPolls.map(([cat, q]) => line('yes_no', cat, q, 'Yes;No')),
  ...c.imageChoicePolls.map(([cat, q, o]) => line('picture', cat, q, list(o))),
  ...c.specialPolls.map(([kind, cat, q, o]) => line(kind, cat, q, list(o))),
];

const num = (g, keys) => list(keys.map((k) => g[k]));
const predictions = [
  ...c.predWinner.map((p) => line('winner', p.category, p.question, list(p.options))),
  ...c.predYesNo.map((p) => line('yes_no', p.category, p.question, 'Yes;No')),
  ...c.predChoice.map((p) => line('choice', p.category, p.question, list(p.options))),
  ...c.predRangeChoice.map((p) => line('range_choice', p.category, p.question, list(p.options), p.unit)),
  ...c.predCustom.map((p) => line('custom', p.category, p.question, list(p.options))),
  ...c.predExact.map((p) => line('exact_number', p.category, p.question, num(p.config, ['min', 'max', 'step', 'unit', 'tolerance']))),
  ...c.predRange.map((p) => line('numeric_range', p.category, p.question, num(p.config, ['min', 'max', 'step', 'unit', 'max_width']))),
  ...c.predPercentage.map((p) => line('percentage', p.category, p.question, p.config.tolerance)),
  ...c.predScore.map((p) => line('score', p.category, p.question, num(p.config, ['team_a', 'team_b', 'max', 'outcome_share']))),
  ...c.predDate.map((p) => line('date', p.category, p.question, num(p.config, ['days', 'tolerance_days']))),
  ...c.predRanking.map((p) => line('ranking', p.category, p.question, list(p.config.items))),
];
const questions = c.challenge.questions.map(([q, o, right]) => line(q, list(o), right));

const template = readFileSync(here('seed-template.sql'), 'utf8');
const parts = {
  '{{VOICE_BASE}}': VOICE_BASE,
  '{{POLLS}}': polls.join('\n'),
  '{{PREDICTIONS}}': predictions.join('\n'),
  '{{CHALLENGE_TITLE}}': c.challenge.title.replace(/^DEMO: /, ''),
  '{{CHALLENGE_INTRO}}': c.challenge.intro,
  '{{QUESTIONS}}': questions.join('\n'),
};
let sql = template;
for (const [k, v] of Object.entries(parts)) sql = sql.replace(k, () => v);
writeFileSync(here('demo-seed.sql'), sql);
console.log(`${polls.length} polls, ${predictions.length} predictions, ${questions.length} quiz questions, ${Math.round(sql.length / 1024)} KB`);
