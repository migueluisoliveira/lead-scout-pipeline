import { existsSync, readFileSync } from 'node:fs';
import { writeAtomic } from './files.ts';

interface Entry { at: string; usd: number; what: string }

export class OverBudget extends Error {}

const cents = (usd: number) => Math.round(usd * 1e4); // hundredths of a cent, so 0.1 + 0.2 fits in 0.3

/** Every charge so far. An unreadable ledger stops the run: unknown spend is not zero spend. */
export function readLedger(path: string): Entry[] {
  if (!existsSync(path)) return [];
  let j: unknown;
  try { j = JSON.parse(readFileSync(path, 'utf8')); } catch { throw new Error(`${path} is not valid JSON, so what was spent is unknown. Repair it before running`); }
  if (!Array.isArray(j) || !j.every(e => typeof e?.usd === 'number' && Number.isFinite(e.usd) && e.usd >= 0)) throw new Error(`${path} has an entry without a valid amount. Repair it before running`);
  return j as Entry[];
}

export const spent = (ledger: Entry[]): number => ledger.reduce((t, e) => t + cents(e.usd), 0) / 1e4;

/** Books the cost of a whole run before its first paid call. Nothing is given back when a call fails: it may have been billed. */
export function reserve(path: string, capUsd: number, usd: number, what: string, now: Date): void {
  const ledger = readLedger(path);
  const before = spent(ledger);
  if (cents(before) + cents(usd) > cents(capUsd)) throw new OverBudget(`$${before.toFixed(2)} of $${capUsd.toFixed(2)} used and this run could cost $${usd.toFixed(2)}. Nothing was searched`);
  writeAtomic(path, JSON.stringify([...ledger, { at: now.toISOString(), usd, what }], null, 1));
}
