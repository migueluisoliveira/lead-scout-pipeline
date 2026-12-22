import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lint } from '../src/lint.ts';
import type { Lead, Signal } from '../src/types.ts';
import { config, lead, phone } from './build.ts';

const cfg = config();
const busy: Signal = { key: 'busy', points: 20, evidence: '60 reviews' };
const noBooking: Signal = { key: 'no-booking', points: 15, evidence: 'no booking' };
const rules = (leads: Lead[], c = cfg) => lint(leads, c).map(f => f.rule);

test('a clean lead has nothing to report', () => assert.deepEqual(rules([lead([busy, noBooking])]), []));

test('a lead that joined the do-not-contact list after it was stored is reported', () => {
  assert.deepEqual(rules([lead([], { phone: phone(800) })], config({ doNotContact: { ids: [], hosts: [], phones: [phone(800)] } })), ['do-not-contact']);
});

test('a score or a band edited by hand, or left over from old weights, no longer matches its evidence', () => {
  assert.deepEqual(rules([lead([busy], { score: 25 })]), ['score']);
  assert.deepEqual(rules([lead([busy], { band: 'call' })]), ['band']);
});

test('one business in two rows would be called twice', () => {
  const a = lead();
  assert.deepEqual(rules([a, lead([], { phone: a.phone })]), ['duplicate']);
});

test('phones: not a full number, or from another country', () => {
  assert.deepEqual(rules([lead([], { phone: '12' })]), ['phone']);
  assert.deepEqual(rules([lead([], { phone: '+1 202-555-0100' })]), ['phone']);
});

test('broken characters are found, real accents are not', () => {
  assert.deepEqual(rules([lead([], { name: 'CafÃ© Velmo' }), lead([], { name: 'Velmo\ufffd' })]), ['text', 'text']);
  assert.deepEqual(rules([lead([], { name: 'Café São Ânimo' })]), []);
});

test('a recruiting inbox stored as the contact is reported', () => assert.deepEqual(rules([lead([], { email: 'jobs@a.example' })]), ['email']));

test('a claim about a site nobody could read is reported', () => assert.deepEqual(rules([lead([noBooking], { unread: 'HTTP 503' })]), ['evidence']));

test('a signal on nearly every business of a sector is a broken reader, not a market', () => {
  const batch = (hits: number, n: number) => Array.from({ length: n }, (_, i) => lead(i < hits ? [noBooking] : []));
  assert.deepEqual(rules(batch(8, 10)), ['too-common']);
  assert.deepEqual(rules(batch(7, 10)), []);
  assert.deepEqual(rules(batch(4, 4)), [], 'too few to say');
  assert.deepEqual(rules([...batch(8, 10), ...Array.from({ length: 5 }, () => lead([], { unread: 'timed out' }))]), ['too-common'], 'sites not read do not hide it');
});
