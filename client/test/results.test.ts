import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildResults, percentages, summarise } from '../src/lib/results.ts';

test('percentages always sum to 100', () => {
  for (const counts of [[1, 1, 1], [2, 1], [77, 23], [1, 0, 0, 0], [333, 333, 334], [5, 3, 1, 1]]) {
    assert.equal(percentages(counts).reduce((s, n) => s + n, 0), 100, counts.join(','));
  }
  assert.deepEqual(percentages([0, 0]), [0, 0]);
});

test('summary says results are developing below the threshold', () => {
  const text = summarise([{ label: 'Yes', pct: 75 }, { label: 'No', pct: 25 }], 4, 20);
  assert.match(text, /still developing/);
  assert.doesNotMatch(text, /75%/);
  assert.match(summarise([{ label: 'Yes', pct: 0 }, { label: 'No', pct: 0 }], 0, 20), /No votes yet/);
});

test('summary reports a majority without calling it correct or giving reasons', () => {
  const text = summarise([{ label: 'Work from home', pct: 72 }, { label: 'Office', pct: 28 }], 1000, 20);
  assert.match(text, /Most participating users \(72%\) chose "Work from home"/);
  assert.doesNotMatch(text, /right|correct|because|prefer/i);
});

test('summary describes a close split and a plurality', () => {
  assert.match(summarise([{ label: 'A', pct: 34 }, { label: 'B', pct: 33 }, { label: 'C', pct: 33 }], 500, 20), /closely split/);
  assert.match(summarise([{ label: 'A', pct: 45 }, { label: 'B', pct: 35 }, { label: 'C', pct: 20 }], 500, 20), /No option has a majority/);
});

test('results mark the voter as leading, tied or trailing', () => {
  const options = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
  assert.equal(buildResults(options, { a: 3, b: 1 }, 'a', 1).position, 'leading');
  assert.equal(buildResults(options, { a: 3, b: 1 }, 'b', 1).position, 'trailing');
  assert.equal(buildResults(options, { a: 2, b: 2 }, 'b', 1).position, 'tied');
  const r = buildResults(options, { a: 3, b: 1 }, 'b', 1);
  assert.equal(r.myPct, 25);
  assert.equal(r.total, 4);
});
