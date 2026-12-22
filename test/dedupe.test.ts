import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dedupe } from '../src/dedupe.ts';
import { random } from '../src/generate.ts';
import { hostOf, onHost, phoneKey } from '../src/identity.ts';
import type { Place } from '../src/types.ts';
import { config, lead, phone, place } from './build.ts';

const cfg = config();
const dnc = (over: object) => config({ doNotContact: { ids: [], phones: [], hosts: [], ...over } });

test('the same phone written four ways is one phone', () => {
  for (const p of ['+44 7700 900123', '0044 7700 900123', '07700 900123', '+44 (0)7700 900-123']) assert.equal(phoneKey(p, 'GB', cfg.dialCodes), '+447700900123', p);
  assert.equal(phoneKey('123', 'GB', cfg.dialCodes), null);
  assert.equal(phoneKey('07700 900123', 'XX', cfg.dialCodes), null, 'no calling code known: not a guess');
});

test('a look-alike domain is not the same host', () => {
  assert.equal(hostOf('www.B1.example/contact'), 'b1.example');
  assert.equal(onHost('eu.bookings.example', ['bookings.example']), 'bookings.example');
  assert.equal(onHost('notbookings.example', ['bookings.example']), undefined);
});

test('two listings with the same site are one business, and the one with more reviews speaks for it', () => {
  const a = place({ reviews: 5 }), b = place({ website: a.website, reviews: 80 });
  const d = dedupe([a, b], [], cfg);
  assert.deepEqual([d.fresh.map(p => p.id), d.merged], [[b.id], 1]);
});

test('two records linked only through a third are still one business', () => {
  const a = place(), c = place(), link = place({ phone: a.phone, website: c.website });
  assert.equal(dedupe([a, c, link], [], cfg).fresh.length, 1);
});

test('a page on a social network is not an identity: everyone is on the same host', () => {
  const at = (x: string) => place({ website: `https://social.example/${x}` });
  assert.equal(dedupe([at('one'), at('two')], [], cfg).fresh.length, 2);
});

test('a business already stored is not found again under a new place id', () => {
  const l = lead();
  const d = dedupe([place({ phone: l.phone })], [l], cfg);
  assert.deepEqual([d.fresh, d.known], [[], 1]);
});

test('do not contact works by phone, site and id, however the phone is written', () => {
  const p = place({ phone: phone(500) });
  for (const over of [{ phones: ['0044 7700 900 500'] }, { hosts: [`www.${hostOf(p.website)}`] }, { ids: [p.id] }]) {
    const d = dedupe([p], [], dnc(over));
    assert.deepEqual([d.fresh, d.blocked], [[], 1], JSON.stringify(over));
  }
});

test('do not contact covers the other branch too: they share a site, so they are the same business', () => {
  const a = place({ phone: phone(501) }), b = place({ website: a.website });
  assert.deepEqual(dedupe([b, a], [], dnc({ phones: [phone(501)] })).fresh, []);
  // also when the listing that ties them together was stored earlier
  const old = lead([], { phone: phone(501) });
  assert.equal(dedupe([place({ website: old.website })], [old], dnc({ phones: [phone(501)] })).blocked, 1);
});

test('property: the order of the results never changes who is kept', () => {
  const r = random(1);
  for (let round = 0; round < 200; round++) {
    // few phones and sites, so chains of shared keys are common
    const items: Place[] = Array.from({ length: 8 }, (_, i) => place({ id: `gen-${round}-${i}`, phone: phone(Math.floor(r() * 5)), website: `https://s${Math.floor(r() * 5)}.example/`, reviews: Math.floor(r() * 3) }));
    const shuffled = items.map(x => [r(), x] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const kept = (xs: Place[]) => dedupe(xs, [], cfg).fresh.map(p => p.id).sort();
    assert.deepEqual(kept(shuffled), kept(items));
  }
});
