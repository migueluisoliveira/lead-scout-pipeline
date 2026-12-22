import { keysOf, phoneKey } from './identity.ts';
import type { Config, Lead, Place } from './types.ts';

export interface Deduped { fresh: Place[]; known: number; blocked: number; merged: number }

type Cfg = Pick<Config, 'dialCodes' | 'sharedHosts' | 'doNotContact'>;

/** Groups records that share a key, directly or through a third record. */
export function groups<T>(items: T[], keys: (t: T) => string[]): T[][] {
  const parent = items.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)));
  const owner = new Map<string, number>();
  items.forEach((t, i) => {
    for (const k of keys(t)) {
      const o = owner.get(k);
      if (o === undefined) owner.set(k, i);
      else parent[root(i)] = root(o);
    }
  });
  const out = new Map<number, T[]>();
  items.forEach((t, i) => { const r = root(i); out.set(r, [...(out.get(r) ?? []), t]); });
  return [...out.values()];
}

/** The do-not-contact list as keys. A phone on it must be complete: it has no country to complete it with. */
export function blockedKeys(d: Config['doNotContact']): Set<string> {
  return new Set([
    ...d.ids.map(x => `id:${x}`),
    ...d.phones.map(x => `tel:${phoneKey(x, '', {})}`),
    ...d.hosts.map(x => `host:${x.toLowerCase().replace(/^www\./, '')}`),
  ]);
}

/**
 * One place per business, none already known, none on the do-not-contact list.
 * The rules apply to the whole group: if one branch asked not to be contacted, neither is the other.
 */
export function dedupe(found: Place[], leads: Lead[], cfg: Cfg): Deduped {
  const blocked = blockedKeys(cfg.doNotContact);
  const out: Deduped = { fresh: [], known: 0, blocked: 0, merged: 0 };
  type Item = { place: Place } | { lead: Lead };
  const items: Item[] = [...leads.map(lead => ({ lead })), ...found.map(place => ({ place }))];
  const keys = (i: Item) => keysOf('lead' in i ? i.lead : i.place, cfg);
  for (const g of groups(items, keys)) {
    const places = g.flatMap(i => ('place' in i ? [i.place] : []));
    if (!places.length) continue;
    if (g.some(i => keys(i).some(k => blocked.has(k)))) { out.blocked += places.length; continue; }
    if (places.length < g.length) { out.known += places.length; continue; }
    // The branch with the most reviews speaks for the business; the id breaks ties, so the order of the results doesn't matter.
    places.sort((a, b) => b.reviews - a.reviews || (a.id < b.id ? -1 : 1));
    out.fresh.push(places[0]!);
    out.merged += places.length - 1;
  }
  return out;
}
