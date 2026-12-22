import { AGENT, getPage, type Web } from './web.ts';

interface Rule { allow: boolean; path: string }

/** The rules for us: our own group if there is one, else `*` (RFC 9309). */
export function parseRobots(text: string, agent = AGENT): Rule[] {
  const groups = new Map<string, Rule[]>();
  let names: string[] = [];
  let open = false; // still reading the user-agent lines of a group
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const value = m[2]!.trim();
    if (m[1]!.toLowerCase() === 'user-agent') {
      if (!open) names = [];
      open = true;
      names.push(value.toLowerCase());
      if (!groups.has(value.toLowerCase())) groups.set(value.toLowerCase(), []);
    } else {
      open = false;
      if (value) for (const n of names) groups.get(n)!.push({ allow: m[1]!.toLowerCase() === 'allow', path: value });
    }
  }
  return groups.get(agent) ?? groups.get('*') ?? [];
}

/** The longest matching rule wins; on a tie, allow. */
export function mayRead(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    const re = new RegExp('^' + r.path.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\$(?!$)/g, '\\$'));
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return best?.allow ?? true;
}

/** Asks each origin once. No robots.txt means yes; a server that fails means no. */
export function robotsGate(web: Web): (u: URL) => Promise<boolean> {
  const seen = new Map<string, Promise<Rule[] | null>>();
  return async u => {
    let rules = seen.get(u.origin);
    if (!rules) {
      rules = getPage(new URL('/robots.txt', u), web).then(p => (p.status >= 500 ? null : p.status >= 400 ? [] : parseRobots(p.text)), () => null);
      seen.set(u.origin, rules);
    }
    const r = await rules;
    return r !== null && mayRead(r, u.pathname + u.search);
  };
}
