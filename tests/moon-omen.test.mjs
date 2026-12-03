// tests/moon-omen.test.mjs -- node:test for the moon-omen core skill.
// Dates below were verified against the live app (round 1 headless check):
// 2000-01-06 reads New Moon, 2026-12-03 reads Last Quarter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { moonOmenSkill } from '../skeleton-core/skills/moon-omen.js';

async function phase(date) {
  const r = await moonOmenSkill.run({ date });
  assert.equal(r.ok, true);
  return r.result;
}

test('2000-01-06 is New Moon (phase 0)', async () => {
  const r = await phase('2000-01-06');
  assert.equal(r.phaseIndex, 0);
  assert.equal(r.phase, 'New Moon');
});

test('2000-01-21 is Full Moon (phase 4)', async () => {
  const r = await phase('2000-01-21');
  assert.equal(r.phaseIndex, 4);
  assert.equal(r.phase, 'Full Moon');
});

test('2026-12-03 is Last Quarter (phase 6)', async () => {
  const r = await phase('2026-12-03');
  assert.equal(r.phaseIndex, 6);
  assert.equal(r.phase, 'Last Quarter');
});

test('phases walk 0-7 across one lunar cycle from the 2000-01-06 epoch', async () => {
  const probes = [
    ['2000-01-06', 0], ['2000-01-10', 1], ['2000-01-17', 2],
    ['2000-01-21', 4], ['2000-01-28', 5], ['2000-02-01', 7],
  ];
  for (const [date, idx] of probes) {
    const r = await phase(date);
    assert.equal(r.phaseIndex, idx, date);
  }
});

test('every phase has a non-empty omen', async () => {
  const dates = ['2000-01-06', '2000-01-10', '2000-01-17', '2000-01-21', '2000-01-24', '2000-01-28', '2026-12-03', '2000-02-01'];
  const seen = new Set();
  for (const d of dates) {
    const r = await phase(d);
    assert.ok(r.omen && r.omen.length > 10, d);
    assert.ok(r.date.startsWith(d), d);
    seen.add(r.phaseIndex);
  }
  assert.ok(seen.size >= 7, 'covers almost all 8 phases');
});

test('invalid date throws HauntError MOON_BAD_DATE', async () => {
  await assert.rejects(
    () => moonOmenSkill.run({ date: 'not-a-date' }),
    err => err.code === 'MOON_BAD_DATE',
  );
});

test('no date given reads tonight (returns a valid phase)', async () => {
  const r = await moonOmenSkill.run({});
  assert.equal(r.ok, true);
  assert.ok(r.result.phaseIndex >= 0 && r.result.phaseIndex <= 7);
});
