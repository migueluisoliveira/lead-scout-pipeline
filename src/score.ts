import type { Band, Config, Kind, Place, Signal, SignalKey, SiteRead } from './types.ts';

/** Every point needs a reason. The two that surprise people have an ADR: no-website (001) and has-platform (002). */
export const WEIGHTS: Record<SignalKey, number> = {
  busy: 20,
  'no-booking': 15,
  'no-messaging': 15,
  'front-desk-ad': 15,
  'long-hours': 10,
  'phone-only': 10,
  'no-website': 5,
  'has-platform': -15,
};

const BUSY = 50;
const LONG_WEEK = 70;

/** What the search result alone can tell. Also used to decide whose site is worth reading. */
export function placeSignals(p: Place, kind: Kind, w: Config['weights']): Signal[] {
  const out: Signal[] = [];
  const hit = (key: SignalKey, evidence: string) => out.push({ key, points: w[key], evidence });
  if (p.reviews >= BUSY) hit('busy', `${p.reviews} reviews`);
  // A six-day week is normal. Hotels and restaurants are open all week by nature.
  if (kind !== 'hospitality' && p.hours && p.hours.days === 7 && p.hours.week >= LONG_WEEK) hit('long-hours', `open 7 days, ${Math.round(p.hours.week)} hours a week`);
  if (!p.website) hit('no-website', 'no website in the listing');
  return out;
}

/** What the site can tell. A site that couldn't be read adds nothing, in either direction. */
export function siteSignals(read: SiteRead, kind: Kind, w: Config['weights']): Signal[] {
  if (!read.ok) return [];
  const f = read.facts;
  const out: Signal[] = [];
  const hit = (key: SignalKey, evidence: string) => out.push({ key, points: w[key], evidence });
  if (f.bookingPlatform) hit('has-platform', `books through ${f.bookingPlatform}`);
  // One gap per business: for a shop it's order questions, for everyone else it's booking.
  if (kind === 'shop') { if (!f.messaging) hit('no-messaging', 'no chat or messaging link on the site'); }
  else if (!f.booking && !f.bookingPlatform && !f.messaging) hit('no-booking', 'no online booking or messaging link on the site');
  if (f.frontDeskAd) hit('front-desk-ad', `"${f.frontDeskAd}"`);
  if (!f.form && !f.emails.length && !f.messaging && !f.booking && !f.bookingPlatform) hit('phone-only', 'no form, email or booking on the site');
  return out;
}

export const total = (signals: Signal[]): number => Math.max(0, Math.min(100, signals.reduce((t, s) => t + s.points, 0)));

/** The first contact is a call, so a lead without a phone waits whatever its score. */
export const band = (score: number, phone: string | null, callLine: number): Band => (phone && score >= callLine ? 'call' : 'later');
