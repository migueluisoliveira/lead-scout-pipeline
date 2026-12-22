import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { phoneKey } from './identity.ts';
import { WEIGHTS } from './score.ts';
import type { Config } from './types.ts';

const DEFAULTS = {
  dataDir: 'data', searchesPerRun: 4, checkPerRun: 20, callLine: 30, maxReviews: 2000, apiKeyEnv: 'PLACES_API_KEY', bookingHosts: [],
  sharedHosts: ['facebook.com', 'instagram.com', 'linktr.ee', 'google.com', 'wa.me'],
};
const KEYS = new Set([...Object.keys(DEFAULTS), 'areas', 'sectors', 'dialCodes', 'budget', 'weights', 'doNotContact']);

/** Every mistake that would only show up later, as a wrong call or a wrong bill, stops the start instead. */
export function loadConfig(path: string): Config {
  const j = JSON.parse(readFileSync(path, 'utf8')) as Record<string, any>;
  const need = (ok: unknown, why: string) => { if (!ok) throw new Error(`${path}: ${why}`); };
  for (const k of Object.keys(j)) need(KEYS.has(k), `unknown key "${k}"`);
  const dnc = j.doNotContact ?? {};
  for (const k of Object.keys(dnc)) need(['ids', 'phones', 'hosts'].includes(k), `unknown key "doNotContact.${k}"`);
  const cfg: Config = { ...DEFAULTS, ...j, weights: { ...WEIGHTS, ...j.weights }, doNotContact: { ids: [], phones: [], hosts: [], ...dnc } } as unknown as Config;
  const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string' && x);

  need(Array.isArray(cfg.areas) && cfg.areas.length && cfg.areas.every(a => a?.town && a.country), 'areas needs at least one { town, country }');
  need(Array.isArray(cfg.sectors) && cfg.sectors.length && cfg.sectors.every(s => s?.name && s.query && ['service', 'shop', 'hospitality'].includes(s.kind)), 'sectors needs { name, query, kind: service | shop | hospitality }');
  for (const a of cfg.areas) need(/^\d{1,3}$/.test(cfg.dialCodes?.[a.country] ?? ''), `dialCodes has no calling code for ${a.country}`);
  for (const k of ['searchesPerRun', 'checkPerRun'] as const) need(Number.isInteger(cfg[k]) && cfg[k] > 0, `${k} must be a whole number above 0`);
  for (const k of ['callLine', 'maxReviews'] as const) need(Number.isFinite(cfg[k]) && cfg[k] >= 0, `${k} must be a number`);
  for (const k of ['capUsd', 'searchUsd'] as const) need(Number.isFinite(cfg.budget?.[k]) && cfg.budget[k] >= 0, `budget.${k} must be a number (what one search costs you is on your provider's price list)`);
  for (const [k, v] of Object.entries(cfg.weights)) need(k in WEIGHTS && Number.isFinite(v), `weights.${k} is not a known signal with a number`);
  for (const k of ['bookingHosts', 'sharedHosts'] as const) need(texts(cfg[k]), `${k} must be a list of hosts`);
  for (const k of ['ids', 'phones', 'hosts'] as const) need(texts(cfg.doNotContact[k]), `doNotContact.${k} must be a list`);
  for (const p of cfg.doNotContact.phones) need(phoneKey(p, '', {}), `doNotContact phone "${p}" needs its country code, or it would never match`);
  for (const h of cfg.doNotContact.hosts) need(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(h), `doNotContact host "${h}" must be a bare domain, or it would never match`);
  return { ...cfg, dataDir: resolve(dirname(path), cfg.dataDir) };
}
