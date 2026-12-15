import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FUNNEL_STEPS, biggestDrop, compareWeeks, funnelCounts } from '../src/lib/funnel.ts';
import { eventDocId, dayKey } from '../src/lib/eventIds.ts';
import type { StoredEvent } from '../src/lib/eventsStore.ts';

const ev = (event: string, anonId: string, day = '2026-12-15'): StoredEvent => ({ event: event as StoredEvent['event'], anonId, day });

test('an account counts once per step no matter how often the event repeats', () => {
  const rows = funnelCounts([ev('entry_view', 'a'), ev('entry_view', 'a'), ev('entry_view', 'a'), ev('entry_view', 'b')]);
  assert.equal(rows[0].accounts, 2);
});

test('the funnel keeps its order and computes the drop between steps', () => {
  const events = [
    ev('entry_view', 'a'), ev('entry_view', 'b'), ev('entry_view', 'c'),
    ev('signup_start', 'a'), ev('signup_start', 'b'),
    ev('account_created', 'a'),
    ev('plan_created', 'a'),
    ev('session_started', 'a'),
    ev('session_done', 'a'),
    ev('return_d1', 'a')
  ];
  const rows = funnelCounts(events);
  assert.deepEqual(rows.map(r => r.step), [...FUNNEL_STEPS]);
  assert.deepEqual(rows.map(r => r.accounts), [3, 2, 1, 1, 1, 1, 1]);
  assert.equal(rows[1].fromPrevious, 66.7);
  assert.equal(rows[1].dropped, 1);
  assert.equal(rows[2].dropped, 1);
});

test('the biggest drop is the one worth fixing first', () => {
  const events = [
    ...['a', 'b', 'c', 'd'].map(id => ev('entry_view', id)),
    ...['a', 'b', 'c', 'd'].map(id => ev('signup_start', id)),
    ev('account_created', 'a')
  ];
  const drop = biggestDrop(funnelCounts(events))!;
  assert.equal(drop.from, 'signup_start');
  assert.equal(drop.to, 'account_created');
  assert.equal(drop.lost, 3);
});

test('a week with no events reports zeros, not a guess', () => {
  const rows = funnelCounts([]);
  assert.equal(rows[0].accounts, 0);
  assert.equal(rows[1].fromPrevious, null);
  assert.equal(biggestDrop(rows), null);
});

test('this week and last week are separate windows', () => {
  const today = new Date('2026-12-15T10:00:00');
  const events = [
    ev('entry_view', 'a', '2026-12-15'),
    ev('entry_view', 'b', '2026-12-05'),
    ev('signup_start', 'b', '2026-12-05')
  ];
  const { thisWeek, lastWeek } = compareWeeks(events, today);
  assert.equal(thisWeek[0].accounts, 1);
  assert.equal(thisWeek[1].accounts, 0);
  assert.equal(lastWeek[0].accounts, 1);
  assert.equal(lastWeek[1].accounts, 1);
});

test('the same event on the same day writes the same document, so repeats do not inflate', () => {
  const a = eventDocId('anon123', 'entry_view', dayKey(new Date('2026-12-15T09:00:00')));
  const b = eventDocId('anon123', 'entry_view', dayKey(new Date('2026-12-15T21:00:00')));
  const nextDay = eventDocId('anon123', 'entry_view', dayKey(new Date('2026-12-16T09:00:00')));
  assert.equal(a, b);
  assert.notEqual(a, nextDay);
});

test('a free trial is counted once, not once per visit', () => {
  const day = '2026-12-15';
  const ids = new Set([
    eventDocId('a', 'trial_started', day),
    eventDocId('a', 'trial_started', day),
    eventDocId('a', 'trial_started', day)
  ]);
  assert.equal(ids.size, 1);
});
