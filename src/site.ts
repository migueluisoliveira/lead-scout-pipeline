import { hostOf, onHost } from './identity.ts';
import { robotsGate } from './robots.ts';
import type { Config, SiteFacts, SiteRead } from './types.ts';
import { getPage, type Web } from './web.ts';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#64': '@' };
const decode = (s: string) => s.replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e.toLowerCase()] ?? m);
const toText = (html: string) => decode(html.replace(/<[^>]+>/g, '\n')).replace(/[ \t]+/g, ' ');

/** An inbox for job seekers never reaches the person who decides. */
export const isRecruiting = (email: string) => /^(jobs?|careers?|hr|cv|recruit\w*|talent|vacanc\w*|people)([._+-]|$)/i.test(email.split('@')[0]!);

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const BOOK = /\b(book (now|online|an? )|make an? (appointment|booking|reservation)|reserve a table|schedule (a|an|your) )/i;
const ROLE = /\b(receptionist|front desk|office (admin|assistant|manager)|administrative assistant|customer service)\b/i;
const HIRING = /\b(hiring|vacanc(y|ies)|we need|looking for|apply|job opening|full[- ]time|part[- ]time)\b/i;

interface Link { href: string; label: string }
const linksOf = (html: string): Link[] => [...html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)].map(m => ({ href: decode(m[1] ?? m[2] ?? ''), label: toText(m[3]!).replace(/\s+/g, ' ').trim() }));

/** Facts from the pages of one site. Anything it can't point to stays null. */
export function factsOf(pages: { url: string; html: string }[], cfg: Pick<Config, 'bookingHosts'>): SiteFacts {
  const f: SiteFacts = { booking: null, bookingPlatform: null, messaging: null, form: false, frontDeskAd: null, emails: [] };
  const emails = new Set<string>();
  for (const p of pages) {
    const html = p.html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
    const text = toText(html);
    const own = hostOf(p.url);
    // The whole site can be a page on a booking platform.
    if (own) f.bookingPlatform ??= onHost(own, cfg.bookingHosts) ?? null;
    for (const a of linksOf(html)) {
      const host = /^https?:/i.test(a.href) ? hostOf(a.href) : null;
      if (host) f.bookingPlatform ??= onHost(host, cfg.bookingHosts) ?? null;
      if (host && onHost(host, ['wa.me', 'whatsapp.com', 'm.me', 't.me'])) f.messaging ??= a.href;
      if (BOOK.test(a.label) && !/^(tel|mailto):/i.test(a.href)) f.booking ??= a.label;
      if (/^mailto:/i.test(a.href)) emails.add(a.href.slice(7).split('?')[0]!.trim().toLowerCase());
    }
    for (const b of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)) {
      const label = toText(b[1]!).replace(/\s+/g, ' ').trim();
      if (BOOK.test(label)) f.booking ??= label;
      if (/\b(live chat|chat with us)\b/i.test(label)) f.messaging ??= label;
    }
    if (/<form\b[\s\S]*?<textarea\b/i.test(html)) f.form = true;
    for (const m of text.matchAll(EMAIL)) emails.add(m[0].toLowerCase());
    // A "join our team" link is on every site. Only an ad that names the role counts.
    for (const line of text.split('\n')) if (!f.frontDeskAd && line.length < 300 && ROLE.test(line) && HIRING.test(line)) f.frontDeskAd = line.trim();
  }
  f.emails = [...emails].filter(e => new RegExp(`^${EMAIL.source}$`, 'i').test(e) && !/\.(png|jpe?g|gif|webp|svg)$/.test(e));
  return f;
}

/** The address to write to: the business's own domain first, never a recruiting inbox. */
export function pickEmail(emails: string[], website: string | null): string | null {
  const usable = emails.filter(e => !isRecruiting(e));
  const host = hostOf(website);
  return usable.find(e => host !== null && onHost(e.split('@')[1]!, [host])) ?? usable[0] ?? null;
}

const WORTH = /\b(contact|book|appointment|career|jobs?|vacanc)/i;
const EXTRA = 2;

/** Home page plus up to two pages that usually hold the answers. Any failure on the way makes the whole site "not read". */
export async function readSite(website: string, cfg: Pick<Config, 'bookingHosts'>, web: Web): Promise<SiteRead> {
  try {
    const allowed = robotsGate(web);
    const get = async (u: URL) => {
      const p = await getPage(u, web, allowed);
      if (p.status !== 200) throw new Error(`HTTP ${p.status}`);
      if (!/html/i.test(p.type)) throw new Error('not an HTML page');
      return p;
    };
    const home = await get(new URL(/^[a-z]+:\/\//i.test(website) ? website : `https://${website}`));
    const text = toText(home.text.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')).replace(/\s+/g, ' ').trim();
    // An app that draws itself with JavaScript looks empty from here. Empty isn't "has no booking".
    if (text.length < 80) throw new Error('almost no text without JavaScript');
    const more = new Map<string, URL>();
    for (const a of linksOf(home.text)) {
      if (!WORTH.test(`${a.href} ${a.label}`) || !URL.canParse(a.href, home.url.href)) continue;
      const u = new URL(a.href, home.url);
      u.hash = '';
      if (u.origin === home.url.origin && u.href !== home.url.href) more.set(u.href, u);
    }
    const pages = [home];
    for (const u of [...more.values()].slice(0, EXTRA)) pages.push(await get(u));
    return { ok: true, facts: factsOf(pages.map(p => ({ url: p.url.href, html: p.text })), cfg) };
  } catch (e) {
    const err = e as Error;
    return { ok: false, reason: err.name === 'TimeoutError' ? 'timed out' : err.message };
  }
}
