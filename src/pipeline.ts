import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { reserve } from './budget.ts';
import { dedupe } from './dedupe.ts';
import { withLock, writeAtomic } from './files.ts';
import { hostOf, onHost } from './identity.ts';
import { nextSearches, type Search, type Source } from './places.ts';
import { band, placeSignals, siteSignals, total } from './score.ts';
import { pickEmail, readSite } from './site.ts';
import type { Config, Lead, Place, SiteRead } from './types.ts';
import type { Web } from './web.ts';

interface State { cursor: number; leads: Lead[] }

export interface RunReport {
  searches: Search[]; failed: string[]; found: number; unfit: number; merged: number; known: number; blocked: number; unchecked: number; leads: Lead[];
}

const PARALLEL = 5;
const file = (cfg: Config) => join(cfg.dataDir, 'leads.json');

export function loadState(cfg: Config): State {
  if (!existsSync(file(cfg))) return { cursor: 0, leads: [] };
  let s: State;
  try { s = JSON.parse(readFileSync(file(cfg), 'utf8')) as State; } catch { throw new Error(`${file(cfg)} is not valid JSON`); }
  if (!Array.isArray(s?.leads) || !Number.isInteger(s.cursor)) throw new Error(`${file(cfg)} is not a leads file`);
  return s;
}

export function plan(cfg: Config): { searches: Search[]; usd: number } {
  const searches = nextSearches(cfg, loadState(cfg).cursor);
  return { searches, usd: searches.length * cfg.budget.searchUsd };
}

async function pool<T, R>(items: T[], fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]!); } }));
  return out;
}

export function run(cfg: Config, source: Source, web: Web, now: Date): Promise<RunReport> {
  mkdirSync(cfg.dataDir, { recursive: true });
  return withLock(join(cfg.dataDir, 'run.lock'), async () => {
    const state = loadState(cfg);
    const { searches, usd } = plan(cfg);
    reserve(join(cfg.dataDir, 'spend.json'), cfg.budget.capUsd, usd, `${searches.length} searches`, now);

    const found: Place[] = [];
    const failed: string[] = [];
    for (const s of searches) {
      try { found.push(...(await source(s))); } catch (e) { failed.push(`${s.sector.name} in ${s.area.town}: ${(e as Error).message}`); }
    }
    if (failed.length === searches.length) throw new Error(`every search failed. ${failed.join('; ')}`);

    const kindOf = (p: Place) => cfg.sectors.find(s => s.name === p.sector)!.kind;
    // Identity first, fitness second: a closed branch on the do-not-contact list still blocks the open one.
    const d = dedupe(found, state.leads, cfg);
    const fit = d.fresh.filter(p => p.open && p.reviews <= cfg.maxReviews);
    const early = new Map(fit.map(p => [p, total(placeSignals(p, kindOf(p), cfg.weights))]));
    const picked = fit.sort((a, b) => early.get(b)! - early.get(a)! || b.reviews - a.reviews || (a.id < b.id ? -1 : 1)).slice(0, cfg.checkPerRun);

    const leads = await pool(picked, async (p): Promise<Lead> => {
      const host = hostOf(p.website);
      const read: SiteRead | null = !p.website ? null
        : host && onHost(host, cfg.sharedHosts) ? { ok: false, reason: `only a page on ${host}` }
        : await readSite(p.website, cfg, web);
      const signals = [...placeSignals(p, kindOf(p), cfg.weights), ...(read ? siteSignals(read, kindOf(p), cfg.weights) : [])];
      const score = total(signals);
      const { open: _, ...rest } = p;
      return { ...rest, email: read?.ok ? pickEmail(read.facts.emails, p.website) : null, score, band: band(score, p.phone, cfg.callLine), signals, unread: read && !read.ok ? read.reason : null, foundAt: now.toISOString() };
    });
    leads.sort((a, b) => b.score - a.score || b.reviews - a.reviews);
    writeAtomic(file(cfg), JSON.stringify({ cursor: state.cursor + searches.length, leads: [...state.leads, ...leads] } satisfies State, null, 1));
    return { searches, failed, found: found.length, unfit: d.fresh.length - fit.length, merged: d.merged, known: d.known, blocked: d.blocked, unchecked: fit.length - picked.length, leads };
  });
}
