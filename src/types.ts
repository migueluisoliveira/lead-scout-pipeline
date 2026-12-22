/** How a sector sells: a shop doesn't take bookings, and long hours say nothing about a hotel. */
export type Kind = 'service' | 'shop' | 'hospitality';

export interface Hours { days: number; week: number }

/** A business as the search returns it. */
export interface Place {
  id: string;
  name: string;
  sector: string;
  town: string;
  country: string;
  phone: string | null;
  website: string | null;
  reviews: number;
  hours: Hours | null;
  open: boolean;
}

/** What the site says, each found by code. `null` anywhere means "looked, not found". */
export interface SiteFacts {
  booking: string | null;
  bookingPlatform: string | null;
  messaging: string | null;
  form: boolean;
  frontDeskAd: string | null;
  emails: string[];
}

export type SiteRead = { ok: true; facts: SiteFacts } | { ok: false; reason: string };

export interface Signal { key: SignalKey; points: number; evidence: string }
export type SignalKey = 'busy' | 'no-booking' | 'no-messaging' | 'front-desk-ad' | 'long-hours' | 'phone-only' | 'no-website' | 'has-platform';

export type Band = 'call' | 'later';

export interface Lead extends Omit<Place, 'open'> {
  email: string | null;
  score: number;
  band: Band;
  signals: Signal[];
  /** Why the site couldn't be judged, if it couldn't. */
  unread: string | null;
  foundAt: string;
}

export interface Sector { name: string; query: string; kind: Kind }
export interface Area { town: string; country: string }

export interface Config {
  dataDir: string;
  areas: Area[];
  sectors: Sector[];
  /** Calling code per country, e.g. { "US": "1" }. */
  dialCodes: Record<string, string>;
  searchesPerRun: number;
  checkPerRun: number;
  callLine: number;
  maxReviews: number;
  budget: { capUsd: number; searchUsd: number };
  weights: Record<SignalKey, number>;
  /** Hosts that mean "already pays for online booking". */
  bookingHosts: string[];
  /** Hosts where many businesses have a page. Never proof that two are the same one. */
  sharedHosts: string[];
  doNotContact: { ids: string[]; phones: string[]; hosts: string[] };
  apiKeyEnv: string;
}
