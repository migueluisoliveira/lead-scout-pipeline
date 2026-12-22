import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readLedger, spent } from '../src/budget.ts';
import { generated } from '../src/generate.ts';
import { lint } from '../src/lint.ts';
import { loadState, run } from '../src/pipeline.ts';
import type { Place } from '../src/types.ts';
import { config, html, LONG, NOW, phone, place, web } from './build.ts';

const finds = (...places: Place[]) => async () => places;
const used = (cfg: ReturnType<typeof config>) => spent(readLedger(join(cfg.dataDir, 'spend.json')));

test('the money is booked before the first search, so a crash in the middle can not hide it', async () => {
  const cfg = config();
  let during = -1;
  await run(cfg, async () => { during = used(cfg); return [place()]; }, web({}), NOW);
  assert.equal(during, 0.1);
});

test('over budget: no search is sent and nothing is stored', async () => {
  const cfg = config({ budget: { capUsd: 0.05, searchUsd: 0.1 } });
  let calls = 0;
  await assert.rejects(run(cfg, async () => { calls++; return []; }, web({}), NOW), /Nothing was searched/);
  assert.deepEqual([calls, existsSync(join(cfg.dataDir, 'leads.json'))], [0, false]);
});

test('one failed search does not lose the others; when all fail the run fails, and the money stays booked', async () => {
  const cfg = config({ searchesPerRun: 2 });
  const r = await run(cfg, async s => { if (s.sector.name === 'Dental') throw new Error('HTTP 500'); return [place({ sector: 'Homeware' })]; }, web({}), NOW);
  assert.deepEqual([r.leads.length, r.failed], [1, ['Dental in Eastmoor Quay: HTTP 500']]);
  const all = config();
  await assert.rejects(run(all, async () => { throw new Error('HTTP 403'); }, web({}), NOW), /every search failed.*403/);
  assert.equal(used(all), 0.1);
  assert.equal(loadState(all).cursor, 0, 'the same searches are tried again next time');
});

test('a site that is down is stored as "not read", with no signal from it', async () => {
  const p = place({ reviews: 60 });
  const { leads: [l] } = await run(config(), finds(p), web({ [p.website!]: () => html('', { status: 503 }) }), NOW);
  assert.deepEqual([l!.unread, l!.signals.map(s => s.key)], ['HTTP 503', ['busy']]);
});

test('a page on a social network is not read as if it were their site', async () => {
  const w = web({});
  const { leads: [l] } = await run(config(), finds(place({ website: 'https://social.example/velmo' })), w, NOW);
  assert.deepEqual([l!.unread, w.asked], ['only a page on social.example', []]);
});

test('closed and oversized places are left out, and the best listings get the few site reads', async () => {
  const best = place({ id: 'gen-zz', reviews: 300, hours: { days: 7, week: 80 } }), closed = place({ open: false, reviews: 900 }), huge = place({ reviews: 5000 }), popular = place({ reviews: 400 });
  const r = await run(config({ checkPerRun: 1 }), finds(place(), closed, huge, popular, best), web({}), NOW);
  assert.deepEqual([r.leads.map(l => l.id), r.unfit, r.unchecked], [[best.id], 2, 2]);
});

test('a closed branch on the do-not-contact list still blocks the open one', async () => {
  const closed = place({ open: false, phone: phone(700) }), open = place({ website: closed.website });
  const r = await run(config({ doNotContact: { ids: [], hosts: [], phones: [phone(700)] } }), finds(closed, open), web({}), NOW);
  assert.deepEqual([r.leads, r.blocked], [[], 2]);
});

test('the second run adds to the first and finds nobody twice', async () => {
  const cfg = config(), a = place(), b = place();
  await run(cfg, finds(a), web({}), NOW);
  const r = await run(cfg, finds(a, b), web({}), NOW);
  assert.equal(r.known, 1);
  assert.deepEqual(loadState(cfg).leads.map(l => l.id), [a.id, b.id]);
});

test('a damaged leads file stops the run before anything is spent, or every known lead would come back as new', async () => {
  const cfg = config();
  writeFileSync(join(cfg.dataDir, 'leads.json'), '{"cursor":0,"le');
  await assert.rejects(run(cfg, finds(place()), web({}), NOW), /not valid JSON/);
  assert.equal(used(cfg), 0);
  assert.equal(readFileSync(join(cfg.dataDir, 'leads.json'), 'utf8'), '{"cursor":0,"le');
});

test('the linter and the pipeline agree: what a run writes is always clean', async () => {
  for (let seed = 0; seed < 25; seed++) {
    const cfg = config({ searchesPerRun: 2, checkPerRun: 40 });
    const g = generated(seed);
    await run(cfg, g.source, g.web, NOW);
    const { leads } = loadState(cfg);
    assert.ok(leads.length > 20);
    assert.deepEqual(lint(leads, cfg).filter(f => f.rule !== 'too-common'), [], `seed ${seed}`);
  }
});

test('evidence and score reach the stored lead together', async () => {
  const p = place({ reviews: 60 });
  const { leads: [l] } = await run(config(), finds(p), web({ [p.website!]: () => html(LONG + '<form><textarea></textarea></form><p>jobs@x.example hello@x.example</p>') }), NOW);
  assert.deepEqual([l!.score, l!.band, l!.email, l!.signals.map(s => s.evidence)], [35, 'call', 'hello@x.example', ['60 reviews', 'no online booking or messaging link on the site']]);
});
