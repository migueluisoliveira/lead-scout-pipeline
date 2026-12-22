import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { tmp } from './build.ts';

const EXAMPLE = JSON.parse(readFileSync('examples/scout.json', 'utf8'));
function setup(over: object = {}) {
  const dir = tmp(), path = join(dir, 'scout.json');
  writeFileSync(path, JSON.stringify({ ...EXAMPLE, dataDir: 'data', ...over }));
  const { PLACES_API_KEY: _, ...env } = process.env;
  return { dir, path, cli: (...args: string[]) => spawnSync(process.execPath, ['src/cli.ts', ...args, '--config', path], { encoding: 'utf8', env }) };
}

test('a generated run, then the linter: same seed, same leads', () => {
  const a = setup(), b = setup();
  const out = a.cli('run', '--generated', '3');
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /Budget: \$0\.15 of \$1\.00 used/);
  assert.equal(b.cli('run', '--generated', '3').stdout, out.stdout);
  assert.equal(a.cli('lint', '--generated', '3').status, 0);
});

test('generated leads are stored apart, so none can end up in the real list', () => {
  const s = setup();
  s.cli('run', '--generated', '3');
  assert.ok(existsSync(join(s.dir, 'data/generated-3/leads.json')));
  assert.ok(!existsSync(join(s.dir, 'data/leads.json')));
});

test('a dry run spends and stores nothing', () => {
  const s = setup();
  const out = s.cli('run', '--dry-run');
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /would search: dental clinic in Eastmoor Quay[\s\S]*up to \$0\.15, with \$0\.00 of \$1\.00 used/);
  assert.ok(!existsSync(join(s.dir, 'data')));
});

test('exit codes: 1 no key, 3 the linter found something, 4 over budget', () => {
  assert.equal(setup().cli('run').status, 1);
  const s = setup({ budget: { capUsd: 0.2, searchUsd: 0.05 } });
  assert.equal(s.cli('run', '--generated', '3').status, 0);
  const over = s.cli('run', '--generated', '3');
  assert.deepEqual([over.status, over.stdout], [4, '']);
  const f = join(s.dir, 'data/generated-3/leads.json'), j = JSON.parse(readFileSync(f, 'utf8'));
  j.leads[0].score += 1;
  writeFileSync(f, JSON.stringify(j));
  const lint = s.cli('lint', '--generated', '3');
  assert.equal(lint.status, 3);
  assert.match(lint.stdout, /its signals add up to/);
});

test('a config mistake that would fail silently later stops the start', () => {
  const bad = (over: object, why: RegExp) => assert.throws(() => loadConfig(setup(over).path), why);
  bad({ callline: 40 }, /unknown key "callline"/);
  bad({ doNotContact: { phones: ['07700 900001'] } }, /needs its country code, or it would never match/);
  bad({ doNotContact: { hosts: ['https://a.example/'] } }, /bare domain/);
  bad({ doNotContact: { phone: [] } }, /unknown key "doNotContact.phone"/);
  bad({ budget: { capUsd: 5 } }, /budget.searchUsd/);
  bad({ dialCodes: { GB: '44' } }, /no calling code for US/);
  bad({ weights: { bussy: 3 } }, /weights.bussy/);
  assert.equal(loadConfig(setup({ weights: { busy: 3 } }).path).weights['no-website'], 5, 'the others keep their defaults');
});
