import type { Area, Config, Hours, Place, Sector } from './types.ts';
import type { Fetch } from './web.ts';

export interface Search { area: Area; sector: Sector }
export type Source = (s: Search) => Promise<Place[]>;

const FIELDS = ['id', 'displayName', 'internationalPhoneNumber', 'websiteUri', 'userRatingCount', 'regularOpeningHours.periods', 'businessStatus'].map(f => `places.${f}`).join(',');

const minutes = (p: any): number => p.day * 1440 + (p.hour ?? 0) * 60 + (p.minute ?? 0);

/** Opening periods to days and hours a week. A period without an end means always open. */
export function hoursOf(periods: any[] | undefined): Hours | null {
  if (!periods?.length) return null;
  if (periods.some(p => !p.close)) return { days: 7, week: 168 };
  const week = periods.reduce((t, p) => t + ((minutes(p.close) - minutes(p.open) + 10080) % 10080), 0) / 60;
  return { days: new Set(periods.map(p => p.open.day)).size, week };
}

/**
 * Google Places text search. One attempt per search: the budget was reserved for one,
 * and a request that timed out may have been billed.
 */
export function googlePlaces(key: string, fetch: Fetch): Source {
  return async ({ area, sector }) => {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key, 'x-goog-fieldmask': FIELDS },
      body: JSON.stringify({ textQuery: `${sector.query} in ${area.town}`, regionCode: area.country }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Places search: HTTP ${res.status}`);
    const j = (await res.json()) as { places?: any[] };
    return (j.places ?? []).filter(p => p.id && p.displayName?.text).map(p => ({
      id: String(p.id), name: String(p.displayName.text), sector: sector.name, town: area.town, country: area.country,
      phone: p.internationalPhoneNumber ?? null, website: p.websiteUri ?? null, reviews: Number(p.userRatingCount ?? 0),
      hours: hoursOf(p.regularOpeningHours?.periods), open: (p.businessStatus ?? 'OPERATIONAL') === 'OPERATIONAL',
    }));
  };
}

/** Today's searches: the next few area and sector pairs, picking up where the last run stopped. */
export function nextSearches(cfg: Pick<Config, 'areas' | 'sectors' | 'searchesPerRun'>, cursor: number): Search[] {
  const all = cfg.sectors.flatMap(sector => cfg.areas.map(area => ({ area, sector })));
  return Array.from({ length: Math.min(cfg.searchesPerRun, all.length) }, (_, i) => all[(cursor + i) % all.length]!);
}
