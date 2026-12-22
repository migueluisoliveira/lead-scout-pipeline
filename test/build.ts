// Invented businesses. Phones are from ranges reserved for fiction, sites are on .example.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { band, total, WEIGHTS } from '../src/score.ts';
import type { Config, Lead, Place, Signal, SiteFacts } from '../src/types.ts';
import type { Web } from '../src/web.ts';

export const tmp = () => mkdtempSync(join(tmpdir(), 'scout-'));
export const NOW = new Date('2026-03-02T07:00:00Z');

export const config = (over: Partial<Config> = {}): Config => ({
  dataDir: tmp(), areas: [{ town: 'Eastmoor Quay', country: 'GB' }], sectors: [{ name: 'Dental', query: 'dental clinic', kind: 'service' }, { name: 'Homeware', query: 'homeware shop', kind: 'shop' }],
  dialCodes: { GB: '44', US: '1' }, searchesPerRun: 1, checkPerRun: 10, callLine: 30, maxReviews: 2000, budget: { capUsd: 1, searchUsd: 0.1 }, weights: WEIGHTS,
  bookingHosts: ['bookings.example'], sharedHosts: ['social.example'], doNotContact: { ids: [], phones: [], hosts: [] }, apiKeyEnv: 'KEY', ...over,
});

let n = 0;
export const phone = (i: number) => `+44 7700 900${String(i).padStart(3, '0')}`;
export const place = (over: Partial<Place> = {}): Place => {
  const i = ++n;
  return { id: `gen-${i}`, name: `Business ${i}`, sector: 'Dental', town: 'Eastmoor Quay', country: 'GB', phone: phone(i), website: `https://b${i}.example/`, reviews: 10, hours: { days: 5, week: 40 }, open: true, ...over };
};
export const lead = (signals: Signal[] = [], over: Partial<Lead> = {}): Lead => {
  const { open: _, ...p } = place();
  const score = total(signals);
  return { ...p, email: null, signals, score, band: band(score, p.phone, 30), unread: null, foundAt: NOW.toISOString(), ...over };
};
export const facts = (over: Partial<SiteFacts> = {}): SiteFacts => ({ booking: null, bookingPlatform: null, messaging: null, form: false, frontDeskAd: null, emails: [], ...over });

export const LONG = '<p>We have looked after our customers in this town for many years and would love to meet you too.</p>';
export const html = (body: string, init: ResponseInit = {}) => new Response(body, { headers: { 'content-type': 'text/html' }, ...init });
/** A web made of full URLs. Every host is public unless `addresses` says otherwise. */
export function web(pages: Record<string, () => Response>, addresses: Record<string, string[]> = {}): Web & { asked: string[] } {
  const asked: string[] = [];
  return { asked, lookup: async h => addresses[h] ?? ['1.1.1.1'], fetch: async u => { asked.push(u); return pages[u]?.() ?? new Response('', { status: 404 }); } };
}
