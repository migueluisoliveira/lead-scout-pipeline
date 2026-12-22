import type { Config, Place } from './types.ts';

/** "+" and digits, or null when it can't be a full number. */
export function phoneKey(phone: string | null, country: string, dialCodes: Record<string, string>): string | null {
  if (!phone) return null;
  let p = phone.replace(/\(0\)/g, '').replace(/[^\d+]/g, '').replace(/^00/, '+');
  if (!p.startsWith('+')) {
    const code = dialCodes[country];
    if (!code) return null;
    p = `+${code}${p.replace(/^0/, '')}`;
  }
  return /^\+\d{8,15}$/.test(p) ? p : null;
}

export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try { return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '') || null; } catch { return null; }
}

/** `shop.a.example` belongs to `a.example`, `nota.example` doesn't. */
export const onHost = (host: string, list: string[]): string | undefined => list.find(h => host === h || host.endsWith('.' + h));

type Identity = Pick<Place, 'id' | 'phone' | 'website' | 'country'>;

/** Everything that identifies a business. Sharing any one of these makes two records the same business. */
export function keysOf(p: Identity, cfg: Pick<Config, 'dialCodes' | 'sharedHosts'>): string[] {
  const keys = [`id:${p.id}`];
  const tel = phoneKey(p.phone, p.country, cfg.dialCodes);
  if (tel) keys.push(`tel:${tel}`);
  const host = hostOf(p.website);
  if (host && !onHost(host, cfg.sharedHosts)) keys.push(`host:${host}`);
  return keys;
}
