import assert from 'node:assert/strict';
import { test } from 'node:test';
import { googlePlaces, hoursOf, nextSearches } from '../src/places.ts';
import { config } from './build.ts';

const at = (day: number, hour: number) => ({ day, hour, minute: 0 });
const search = { area: { town: 'Eastmoor Quay', country: 'GB' }, sector: { name: 'Dental', query: 'dental clinic', kind: 'service' as const } };

test('opening hours: a lunch break is one day, a night shift crosses midnight and the end of the week', () => {
  assert.deepEqual(hoursOf([{ open: at(1, 9), close: at(1, 13) }, { open: at(1, 14), close: at(1, 18) }]), { days: 1, week: 8 });
  assert.deepEqual(hoursOf([{ open: at(6, 20), close: at(0, 2) }]), { days: 1, week: 6 });
  assert.deepEqual(hoursOf([{ open: at(0, 0) }]), { days: 7, week: 168 });
  assert.equal(hoursOf(undefined), null, 'no hours listed is not "closed"');
});

test('a search asks only for the fields it uses (the fields decide the price) and never retries', async () => {
  const calls: RequestInit[] = [];
  const reply = { places: [{ id: 'gen-1', displayName: { text: 'Velmo Dental' }, businessStatus: 'CLOSED_PERMANENTLY' }, { id: 'gen-2' }] };
  const got = await googlePlaces('k', async (_, init) => { calls.push(init); return Response.json(reply); })(search);
  assert.equal(got.length, 1, 'a result without a name is dropped');
  assert.deepEqual([got[0]!.open, got[0]!.phone, got[0]!.website, got[0]!.reviews, got[0]!.hours], [false, null, null, 0, null]);
  assert.ok(!(calls[0]!.headers as Record<string, string>)['x-goog-fieldmask']!.includes('*'));
  await assert.rejects(googlePlaces('k', async (_, init) => { calls.push(init); return new Response('', { status: 500 }); })(search), /HTTP 500/);
  assert.equal(calls.length, 2);
});

test('runs walk through every area and sector, then start over', () => {
  const cfg = config({ areas: [{ town: 'A', country: 'GB' }, { town: 'B', country: 'GB' }], searchesPerRun: 3 });
  const names = (c: number) => nextSearches(cfg, c).map(s => s.sector.name[0]! + s.area.town);
  assert.deepEqual([names(0), names(3)], [['DA', 'DB', 'HA'], ['HB', 'DA', 'DB']]);
  assert.equal(nextSearches({ ...cfg, searchesPerRun: 50 }, 0).length, 4, 'never the same search twice in one run');
});
