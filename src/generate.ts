import { hostOf } from './identity.ts';
import type { Search, Source } from './places.ts';
import type { Kind, Place } from './types.ts';
import type { Web } from './web.ts';

/** What a generated business really has. The tests compare the site reader's answers with this. */
export interface Truth {
  kind: Kind;
  site: 'none' | 'ok' | 'down' | 'script-only' | 'robots';
  booking: boolean; platform: boolean; messaging: boolean; form: boolean; ad: boolean; email: string | null;
}
export interface Business { place: Place; truth: Truth }

/** Small seeded generator (mulberry32): the same seed gives the same town, on every machine. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

const SYLLABLES = ['bra', 'quo', 'zel', 'vim', 'tor', 'nux', 'pli', 'gar', 'osk', 'wev', 'dri', 'yum'];
// Set aside for drama and fiction by Ofcom (UK) and the NANP (555-01xx, US).
const FICTIONAL = {
  GB: ['+44 7700 900', '+44 113 496 0', '+44 114 496 0', '+44 116 496 0', '+44 117 496 0', '+44 131 496 0', '+44 151 496 0', '+44 161 496 0'],
  US: ['202', '303', '312', '404', '415', '512', '602', '617', '702', '713', '816', '901'].map(a => `+1 ${a}-555-01`),
};
export const PLATFORM = 'bookings.example';

/** Invented businesses for one search. Phones are from ranges reserved for fiction, sites are on .example, which can't exist. */
export function businesses(seed: number, { area, sector }: Search, count = 20): Business[] {
  const r = random(seed ^ hash(`${area.town}|${sector.name}`));
  const chance = (p: number) => r() < p;
  const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
  const out: Business[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count; i++) {
    const word = pick(SYLLABLES) + pick(SYLLABLES) + pick(SYLLABLES);
    const slug = `${word}-${Math.floor(r() * 1e6)}`;
    const site: Truth['site'] = chance(0.15) ? 'none' : pick(['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'down', 'script-only', 'robots']);
    const platform = sector.kind !== 'shop' && chance(0.15);
    const truth: Truth = { kind: sector.kind, site, platform, booking: !platform && chance(0.3), messaging: chance(0.25), form: chance(0.5), ad: chance(0.12), email: chance(0.6) ? `hello@${slug}.example` : null };
    // Two businesses with one number would be merged as one, so each number is used once.
    const newPhone = (): string => {
      const p = area.country === 'GB' ? pick(FICTIONAL.GB) + String(Math.floor(r() * 1000)).padStart(3, '0') : pick(FICTIONAL.US) + String(Math.floor(r() * 100)).padStart(2, '0');
      return used.has(p) ? newPhone() : (used.add(p), p);
    };
    const long = chance(0.2);
    out.push({
      truth,
      place: {
        id: `gen-${slug}`, name: `${word[0]!.toUpperCase()}${word.slice(1)} ${sector.name}`, sector: sector.name, town: area.town, country: area.country,
        phone: chance(0.9) ? newPhone() : null,
        website: site === 'none' ? null : `https://${slug}.example/`,
        reviews: Math.floor(r() ** 3 * 600), hours: chance(0.1) ? null : long ? { days: 7, week: 84 } : { days: 5, week: 40 }, open: chance(0.97),
      },
    });
  }
  // What a real result list has too: the same business listed twice, with a second number and a second id.
  const twin = out.find(b => b.place.website)!;
  out.push({ truth: twin.truth, place: { ...twin.place, id: `${twin.place.id}-b`, phone: null, reviews: Math.floor(twin.place.reviews / 2) } });
  return out;
}

const page = (body: string) => new Response(`<!doctype html><title>Generated site</title>${body}`, { headers: { 'content-type': 'text/html; charset=utf-8' } });

function serve(b: Business, path: string): Response {
  const t = b.truth;
  if (path === '/robots.txt') return t.site === 'robots' ? new Response('User-agent: *\nDisallow: /') : new Response('', { status: 404 });
  if (t.site === 'down') return new Response('', { status: 503 });
  if (t.site === 'script-only') return page('<div id="app"></div><script>draw("Book now")</script>');
  if (path === '/contact') return page(`<h1>Contact</h1>${t.email ? `<a href="mailto:${t.email}">Write to us</a>` : ''}${t.form ? '<form><textarea></textarea></form>' : ''}<p>jobs@${hostOf(b.place.website)}</p>`);
  return page([
    `<h1>${b.place.name}</h1><p>A business that does not exist, in a town that does not exist either. Everything on this page was generated.</p>`,
    '<a href="/contact">Contact</a> <a href="/team">Join our team</a>',
    t.platform ? `<a href="https://${PLATFORM}/${b.place.id}">Reservations</a>` : '',
    t.booking ? '<a href="/reserve">Book an appointment</a>' : '',
    t.messaging ? '<button>Chat with us</button>' : '',
    t.ad ? '<p>We are hiring a receptionist, part-time.</p>' : '',
  ].join('\n'));
}

/** A search and a web that only know the generated businesses. Nothing leaves the machine. */
export function generated(seed: number): { source: Source; web: Web } {
  const sites = new Map<string, Business>();
  return {
    source: async search => {
      const list = businesses(seed, search);
      for (const b of list) { const h = hostOf(b.place.website); if (h && !sites.has(h)) sites.set(h, b); }
      return list.map(b => b.place);
    },
    web: {
      lookup: async host => { if (!sites.has(host)) throw new Error('ENOTFOUND'); return ['1.1.1.1']; },
      fetch: async url => { const u = new URL(url); const b = sites.get(u.hostname); return b ? serve(b, u.pathname) : new Response('', { status: 404 }); },
    },
  };
}
