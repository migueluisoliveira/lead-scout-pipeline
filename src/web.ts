import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;
export type Lookup = (host: string) => Promise<string[]>;
export interface Web { fetch: Fetch; lookup: Lookup }

export const realWeb: Web = {
  fetch: (url, init) => fetch(url, init),
  lookup: async host => (await dnsLookup(host, { all: true })).map(a => a.address),
};

export const AGENT = 'lead-scout-pipeline';
const MAX_BYTES = 1_000_000;
const TIMEOUT = 10_000;
const MAX_REDIRECTS = 5;

const internal = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]] as const) internal.addSubnet(net, bits, 'ipv4');
// Of IPv6, only global unicast (2000::/3) is a public address. Tunnels that wrap an IPv4 address inside it are refused too.
for (const [net, bits] of [['2001::', 32], ['2002::', 16]] as const) internal.addSubnet(net, bits, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function isPublic(address: string): boolean {
  const v = isIP(address);
  if (v === 4) return !internal.check(address, 'ipv4');
  return v === 6 && globalV6.check(address, 'ipv6') && !internal.check(address, 'ipv6');
}

/** The link comes from a listing anyone can edit, so it may point at our own network. */
async function assertPublic(url: URL, lookup: Lookup): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`not a web address (${url.protocol})`);
  if (url.port) throw new Error('unusual port');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [host] : await lookup(host).catch(() => { throw new Error('the domain does not resolve'); });
  if (!addresses.length || !addresses.every(isPublic)) throw new Error('points to a private address');
}

async function readCapped(res: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (res.body) for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length;
    if (size > MAX_BYTES) break; // the rest of a huge page won't change the answer
    chunks.push(c);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export interface Page { url: URL; status: number; type: string; text: string }

/** GET with every redirect checked like the first address. `allowed` is asked before each request. */
export async function getPage(start: URL, web: Web, allowed: (u: URL) => Promise<boolean> = async () => true): Promise<Page> {
  const signal = AbortSignal.timeout(TIMEOUT);
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url, web.lookup);
    if (!(await allowed(url))) throw new Error('robots.txt asks not to read it');
    const res = await web.fetch(url.href, { redirect: 'manual', signal, headers: { 'user-agent': AGENT, accept: 'text/html,text/plain' } });
    const to = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && to) { await res.body?.cancel(); url = new URL(to, url); continue; }
    return { url, status: res.status, type: res.headers.get('content-type') ?? '', text: await readCapped(res) };
  }
  throw new Error('too many redirects');
}
