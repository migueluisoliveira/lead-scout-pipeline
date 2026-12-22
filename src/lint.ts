import { blockedKeys, groups } from './dedupe.ts';
import { keysOf, phoneKey } from './identity.ts';
import { band, total } from './score.ts';
import { isRecruiting } from './site.ts';
import type { Config, Lead, SignalKey } from './types.ts';

export interface Finding { rule: string; lead: string; text: string }

/** UTF-8 read as Latin-1 ("CafÃ©"), or a character already lost. */
const BROKEN = /Ã[\u0080-\u00bf]|Â[\u0080-\u00bf]|â€|\ufffd/;

const FROM_SITE: SignalKey[] = ['no-booking', 'no-messaging', 'front-desk-ad', 'phone-only', 'has-platform'];
const COMMON = 0.7;
const ENOUGH = 5;

/** Judges stored leads by the rules that write them today. Reports, never repairs. */
export function lint(leads: Lead[], cfg: Config): Finding[] {
  const out: Finding[] = [];
  const add = (rule: string, l: Lead, text: string) => out.push({ rule, lead: l.name, text });
  const blocked = blockedKeys(cfg.doNotContact);

  for (const g of groups(leads, l => keysOf(l, cfg))) if (g.length > 1) add('duplicate', g[0]!, `is the same business as ${g.slice(1).map(l => l.name).join(', ')}`);

  for (const l of leads) {
    if (keysOf(l, cfg).some(k => blocked.has(k))) add('do-not-contact', l, 'is on the do-not-contact list and still stored');
    const code = cfg.dialCodes[l.country];
    const tel = phoneKey(l.phone, l.country, cfg.dialCodes);
    if (l.phone && !tel) add('phone', l, `"${l.phone}" is not a full number`);
    else if (tel && code && !tel.startsWith(`+${code}`)) add('phone', l, `${l.phone} is not a ${l.country} number`);
    if (BROKEN.test(l.name)) add('text', l, 'has broken characters in its name');
    if (l.email && isRecruiting(l.email)) add('email', l, `${l.email} is a recruiting inbox`);
    if (l.score !== total(l.signals)) add('score', l, `says ${l.score}, its signals add up to ${total(l.signals)}`);
    const b = band(l.score, l.phone, cfg.callLine);
    if (l.band !== b) add('band', l, `is "${l.band}", its score says "${b}"`);
    if (l.unread && l.signals.some(s => FROM_SITE.includes(s.key))) add('evidence', l, `has a signal from a site that was not read (${l.unread})`);
  }

  // A signal that fires for almost everyone says something about the reader, not about the businesses.
  for (const [sector, all] of Map.groupBy(leads.filter(l => l.website && !l.unread), l => l.sector)) {
    if (all.length < ENOUGH) continue;
    for (const key of FROM_SITE) {
      const n = all.filter(l => l.signals.some(s => s.key === key)).length;
      if (n / all.length > COMMON) out.push({ rule: 'too-common', lead: sector, text: `"${key}" fired on ${n} of ${all.length}: check the site reader before calling anyone` });
    }
  }
  return out;
}
