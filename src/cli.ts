#!/usr/bin/env node
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { OverBudget, readLedger, spent } from './budget.ts';
import { loadConfig } from './config.ts';
import { generated } from './generate.ts';
import { lint } from './lint.ts';
import { loadState, plan, run, type RunReport } from './pipeline.ts';
import { googlePlaces } from './places.ts';
import type { Config, Lead } from './types.ts';
import { realWeb } from './web.ts';

const USAGE = `lead-scout run  --config scout.json [--generated <seed>] [--dry-run]
lead-scout lint --config scout.json [--generated <seed>]

  --generated  invented businesses instead of a paid search; nothing leaves the machine, and they're stored apart
  --dry-run    show the searches and what they could cost, then stop`;

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function card(l: Lead): string {
  return [`${String(l.score).padStart(3)}  ${l.name}, ${l.town}  ${l.phone ?? 'no phone'}${l.email ? `  ${l.email}` : ''}`,
    ...l.signals.map(s => `       ${signed(s.points).padStart(3)}  ${s.evidence}`),
    ...(l.unread ? [`         ?  site not read: ${l.unread}`] : [])].join('\n');
}

function report(r: RunReport, cfg: Config): string {
  const calls = r.leads.filter(l => l.band === 'call');
  const n = (x: number, what: string) => (x ? [`${x} ${what}`] : []);
  return [
    `${r.searches.length} searches, ${r.found} results: ${[...n(r.merged, 'listed twice'), ...n(r.known, 'already known'), ...n(r.blocked, 'on the do-not-contact list'), ...n(r.unfit, 'closed or too big'), ...n(r.unchecked, 'left for lack of room'), `${r.leads.length} checked`].join(', ')}`,
    ...r.failed.map(f => `Search failed: ${f}`),
    '', `Call (${calls.length})`, ...calls.map(card),
    '', `Later (${r.leads.length - calls.length})`, ...r.leads.filter(l => l.band === 'later').map(card),
    '', `Budget: $${spent(readLedger(join(cfg.dataDir, 'spend.json'))).toFixed(2)} of $${cfg.budget.capUsd.toFixed(2)} used`,
  ].join('\n');
}

async function main(): Promise<number> {
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: { config: { type: 'string' }, generated: { type: 'string' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean' } } });
  const [cmd] = positionals;
  if (v.help) return console.log(USAGE), 0;
  if (!v.config || (cmd !== 'run' && cmd !== 'lint')) return console.error(USAGE), 1;
  if (v.generated !== undefined && !/^\d+$/.test(v.generated)) return console.error('--generated needs a whole number'), 1;
  const cfg = loadConfig(v.config);
  if (v.generated !== undefined) cfg.dataDir = join(cfg.dataDir, `generated-${v.generated}`);

  if (cmd === 'lint') {
    const { leads } = loadState(cfg);
    const found = lint(leads, cfg);
    for (const f of found) console.log(`${f.rule}: ${f.lead} ${f.text}`);
    console.log(found.length ? `${found.length} problems in ${leads.length} leads` : `${leads.length} leads, no problems`);
    return found.length ? 3 : 0;
  }
  if (v['dry-run']) {
    const p = plan(cfg);
    console.log([...p.searches.map(s => `would search: ${s.sector.query} in ${s.area.town}`), `up to $${p.usd.toFixed(2)}, with $${spent(readLedger(join(cfg.dataDir, 'spend.json'))).toFixed(2)} of $${cfg.budget.capUsd.toFixed(2)} used`].join('\n'));
    return 0;
  }
  const key = process.env[cfg.apiKeyEnv];
  if (v.generated === undefined && !key) return console.error(`${cfg.apiKeyEnv} is not set`), 1;
  const { source, web } = v.generated !== undefined ? generated(Number(v.generated)) : { source: googlePlaces(key!, realWeb.fetch), web: realWeb };
  const r = await run(cfg, source, web, new Date());
  console.log(report(r, cfg));
  return r.failed.length ? 2 : 0;
}

main().then(code => { process.exitCode = code; }, (e: unknown) => {
  console.error((e as Error).message);
  process.exitCode = e instanceof OverBudget ? 4 : 2;
});
