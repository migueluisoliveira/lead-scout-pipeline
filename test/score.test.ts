import assert from 'node:assert/strict';
import { test } from 'node:test';
import { band, placeSignals, siteSignals, total, WEIGHTS } from '../src/score.ts';
import type { Kind, SiteFacts } from '../src/types.ts';
import { facts, place } from './build.ts';

const site = (over: Partial<SiteFacts>, kind: Kind = 'service') => siteSignals({ ok: true, facts: facts(over) }, kind, WEIGHTS).map(s => s.key);
const listing = (over: Parameters<typeof place>[0], kind: Kind = 'service') => placeSignals(place(over), kind, WEIGHTS).map(s => s.key);

test('no website alone never makes a call: it is a lucky find, not a reason', () => {
  const s = placeSignals(place({ website: null }), 'service', WEIGHTS);
  assert.deepEqual(s.map(x => [x.key, x.points]), [['no-website', 5]]);
  assert.equal(band(total(s), '+44 7700 900001', 30), 'later');
});

test('a site that could not be read gives no signal: "not seen" is not "has no booking"', () => {
  assert.deepEqual(siteSignals({ ok: false, reason: 'HTTP 503' }, 'service', WEIGHTS), []);
});

test('a business that already pays for a booking platform is a minus, and never also "no booking"', () => {
  assert.deepEqual(site({ bookingPlatform: 'bookings.example' }), ['has-platform']);
  assert.ok(WEIGHTS['has-platform'] < 0);
});

test('a shop is asked about order questions, not about booking', () => {
  assert.deepEqual(site({ form: true }, 'shop'), ['no-messaging']);
  assert.deepEqual(site({ form: true, messaging: 'chat' }, 'shop'), []);
  assert.deepEqual(site({ form: true }, 'service'), ['no-booking']);
});

test('long hours count only from 7 days and 70 hours, and never for a hotel or restaurant', () => {
  assert.deepEqual(listing({ hours: { days: 7, week: 70 } }), ['long-hours']);
  assert.deepEqual(listing({ hours: { days: 6, week: 90 } }), []);
  assert.deepEqual(listing({ hours: { days: 7, week: 69 } }), []);
  assert.deepEqual(listing({ hours: { days: 7, week: 168 } }, 'hospitality'), []);
});

test('50 reviews is busy, 49 is not', () => {
  assert.deepEqual([listing({ reviews: 49 }), listing({ reviews: 50 })], [[], ['busy']]);
});

test('"phone is the only way in" needs every other way to be missing', () => {
  assert.ok(site({}).includes('phone-only'));
  for (const f of [{ form: true }, { emails: ['a@b.example'] }, { messaging: 'x' }, { booking: 'x' }, { bookingPlatform: 'x' }]) assert.ok(!site(f).includes('phone-only'), JSON.stringify(f));
});

test('the front desk ad quotes the ad, so the caller can check it first', () => {
  const [, ad] = siteSignals({ ok: true, facts: facts({ form: true, frontDeskAd: 'We are hiring a receptionist' }) }, 'service', WEIGHTS);
  assert.equal(ad!.evidence, '"We are hiring a receptionist"');
});

test('the score stays between 0 and 100', () => {
  assert.equal(total([{ key: 'has-platform', points: -15, evidence: '' }]), 0);
  assert.equal(total([{ key: 'busy', points: 90, evidence: '' }, { key: 'no-booking', points: 90, evidence: '' }]), 100);
});

test('without a phone a lead is never "call", whatever the score', () => {
  assert.equal(band(100, null, 30), 'later');
  assert.deepEqual([band(29, '+1', 30), band(30, '+1', 30)], ['later', 'call']);
});
