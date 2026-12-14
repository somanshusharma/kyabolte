import assert from 'node:assert/strict';
import { test } from 'node:test';
import { percentages, slugify } from '../src/services/polls.js';
import { templateSummary } from '../src/services/summary.js';

test('percentages always sum to 100', () => {
  for (const counts of [[1, 1, 1], [2, 1], [77, 23], [1, 0, 0, 0], [333, 333, 334], [5, 3, 1, 1]]) {
    assert.equal(percentages(counts).reduce((s, n) => s + n, 0), 100, counts.join(','));
  }
  assert.deepEqual(percentages([0, 0]), [0, 0]);
  assert.deepEqual(percentages([77, 23]), [77, 23]);
});

test('summary says results are developing below the threshold', () => {
  const text = templateSummary({ question: 'q', total: 4, minVotes: 20, options: [{ label: 'Yes', pct: 75 }, { label: 'No', pct: 25 }] });
  assert.match(text, /still developing/);
  assert.doesNotMatch(text, /75%/);
});

test('summary reports a majority without calling it correct', () => {
  const text = templateSummary({ question: 'q', total: 1000, minVotes: 20, options: [{ label: 'Yes.', pct: 62 }, { label: 'No', pct: 38 }] });
  assert.match(text, /Most participating users \(62%\) chose "Yes"/);
  assert.match(text, /significant share \(38%\)/);
  assert.doesNotMatch(text, /right|correct|because/i);
});

test('summary describes a close split and a plurality', () => {
  const split = templateSummary({ question: 'q', total: 500, minVotes: 20, options: [{ label: 'A', pct: 34 }, { label: 'B', pct: 33 }, { label: 'C', pct: 33 }] });
  assert.match(split, /closely split/);
  const plurality = templateSummary({ question: 'q', total: 500, minVotes: 20, options: [{ label: 'A', pct: 45 }, { label: 'B', pct: 35 }, { label: 'C', pct: 20 }] });
  assert.match(plurality, /No option has a majority/);
});

test('slugs are url-safe and unique', () => {
  const a = slugify('Is AI going to create more jobs than it replaces in India?');
  assert.match(a, /^[a-z0-9-]+$/);
  assert.notEqual(a, slugify('Is AI going to create more jobs than it replaces in India?'));
});
