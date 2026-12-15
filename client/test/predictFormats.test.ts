import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerProblem, crowdSummary, defaultAnswer, describeAnswer, scoringRule, starterConfig } from '../src/lib/predictFormats.ts';
import type { PredictionFormat } from '../src/types.ts';

const shape = (format: PredictionFormat, config = starterConfig(format)) => ({ format, config, points: 20, options: [] });

test('every answer format starts with an answer the server accepts', () => {
  const configs = {
    exact_number: { min: 0, max: 600, step: 1, tolerance: 10 },
    numeric_range: { min: 0, max: 100, step: 1, max_width: 20 },
    percentage: { tolerance: 5 },
    score: { team_a: 'India', team_b: 'Australia', max: 10, outcome_share: 30 },
    date: { min_date: '2027-01-01', max_date: '2027-12-31', tolerance_days: 3 },
    ranking: { items: ['A', 'B', 'C', 'D'] },
  } as const;
  for (const [format, config] of Object.entries(configs)) {
    const p = { format: format as PredictionFormat, config };
    assert.equal(answerProblem(p, defaultAnswer(p)), null, format);
  }
});

test('answer checks mirror the server', () => {
  const range = { format: 'numeric_range' as const, config: { min: 0, max: 100, max_width: 20 } };
  assert.match(answerProblem(range, { low: 10, high: 40 })!, /at most 20/);
  assert.match(answerProblem(range, { low: 40, high: 30 })!, /lower/);
  const exact = { format: 'exact_number' as const, config: { min: 0, max: 600 } };
  assert.match(answerProblem(exact, { value: 700 })!, /from 0 to 600/);
  const rank = { format: 'ranking' as const, config: { items: ['A', 'B', 'C'] } };
  assert.ok(answerProblem(rank, { order: [0, 1, 1] }));
  assert.equal(answerProblem(rank, { order: [2, 0, 1] }), null);
  const date = { format: 'date' as const, config: { min_date: '2027-01-01', max_date: '2027-12-31' } };
  assert.ok(answerProblem(date, { date: '2026-12-31' }));
});

test('the scoring rule printed on a slide matches the server rule', () => {
  assert.match(scoringRule({ format: 'exact_number', points: 20, config: { tolerance: 10, unit: 'runs' } }), /20 points for the exact number, 10 points if you are within 10 runs/);
  assert.match(scoringRule({ format: 'score', points: 30, config: { outcome_share: 30 } }), /30 points for the exact score, 9 points for the right result/);
  assert.match(scoringRule({ format: 'percentage', points: 10, config: { tolerance: 5 } }), /within 5 points.*5 points within 10/);
  assert.match(scoringRule({ format: 'winner', points: 1, config: {} }), /1 point if you are right/);
});

test('answers and the crowd read as plain sentences, never as a forecast', () => {
  assert.equal(describeAnswer(shape('score', { team_a: 'India', team_b: 'Australia' }), { a: 2, b: 1 }), 'India 2–1 Australia');
  assert.equal(describeAnswer(shape('ranking', { items: ['A', 'B', 'C'] }), { order: [2, 0, 1] }), '1. C  2. A  3. B');
  const text = crowdSummary({ format: 'percentage', config: {} }, { kind: 'numbers', n: 12, p25: 40, median: 52, p75: 61 });
  assert.match(text!, /12 predictions\. Middle half between 40% and 61%; middle answer 52%/);
  assert.equal(crowdSummary({ format: 'percentage', config: {} }, null), null);
});
