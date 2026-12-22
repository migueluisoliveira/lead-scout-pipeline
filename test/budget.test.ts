import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { OverBudget, readLedger, reserve, spent } from '../src/budget.ts';
import { withLock } from '../src/files.ts';
import { NOW, tmp } from './build.ts';

const ledger = () => join(tmp(), 'spend.json');

test('a run that could pass the cap is refused whole, and nothing is booked', () => {
  const f = ledger();
  reserve(f, 1, 0.9, 'a', NOW);
  assert.throws(() => reserve(f, 1, 0.2, 'b', NOW), OverBudget);
  assert.equal(spent(readLedger(f)), 0.9);
});

test('a budget can be used to the last cent: 0.1 + 0.2 fits in 0.3', () => {
  const f = ledger();
  reserve(f, 0.3, 0.1, 'a', NOW);
  reserve(f, 0.3, 0.2, 'b', NOW);
  assert.equal(spent(readLedger(f)), 0.3);
});

test('an unreadable ledger stops the run: unknown spend is not zero spend', () => {
  for (const bad of ['{', '{}', '[{"usd":"1"}]', '[{"usd":null}]', '[{"usd":-5}]']) {
    const f = ledger();
    writeFileSync(f, bad);
    assert.throws(() => reserve(f, 100, 1, 'x', NOW), /Repair it/, bad);
    assert.equal(readFileSync(f, 'utf8'), bad, 'and it is left as it was');
  }
});

test('two runs at once: the second is refused, or both would see the same budget left', async () => {
  const lock = join(tmp(), 'run.lock');
  await withLock(lock, async () => { await assert.rejects(withLock(lock, async () => {}), /another run is in progress/); });
  assert.ok(!existsSync(lock));
});

test('the lock goes away when a run fails', async () => {
  const lock = join(tmp(), 'run.lock');
  await assert.rejects(withLock(lock, async () => { throw new Error('boom'); }), /boom/);
  assert.ok(!existsSync(lock));
});
