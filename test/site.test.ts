import assert from 'node:assert/strict';
import { test } from 'node:test';
import { businesses, generated } from '../src/generate.ts';
import { mayRead, parseRobots } from '../src/robots.ts';
import { factsOf, pickEmail, readSite } from '../src/site.ts';
import type { Kind } from '../src/types.ts';
import { isPublic } from '../src/web.ts';
import { html, LONG, web } from './build.ts';

const cfg = { bookingHosts: ['bookings.example'] };
const facts = (body: string, url = 'https://a.example/') => factsOf([{ url, html: body }], cfg);
const reason = async (w: ReturnType<typeof web>, site = 'https://a.example/') => { const r = await readSite(site, cfg, w); return r.ok ? 'read' : r.reason; };

test('a "join our team" link is not a job ad: only one that names the front desk counts', () => {
  assert.equal(facts('<a href="/team">Join our team</a><p>Our receptionist will greet you.</p>').frontDeskAd, null);
  assert.equal(facts('<p>We are hiring a senior dentist.</p>').frontDeskAd, null);
  assert.equal(facts('<p>We are hiring a receptionist.</p>').frontDeskAd, 'We are hiring a receptionist.');
});

test('words inside scripts and comments are not on the page', () => {
  const f = facts('<script>label("We are hiring a receptionist")</script><!-- <a href="/b">Book now</a> -->');
  assert.deepEqual([f.booking, f.frontDeskAd], [null, null]);
});

test('booking is found as a link or a button, but "call to book" on a phone link is still the phone', () => {
  assert.equal(facts('<a class="x" href="/r"><b>Book</b> an appointment</a>').booking, 'Book an appointment');
  assert.equal(facts('<button>Book now</button>').booking, 'Book now');
  assert.equal(facts('<a href="tel:+447700900001">Book now</a>').booking, null);
});

test('a platform is recognised by its host: a link, a subdomain, or the whole site; not by a look-alike', () => {
  assert.equal(facts('<a href="https://eu.bookings.example/x">Reservations</a>').bookingPlatform, 'bookings.example');
  assert.equal(facts('<p>hi</p>', 'https://velmo.bookings.example/').bookingPlatform, 'bookings.example');
  assert.equal(facts('<a href="https://notbookings.example/x">x</a>').bookingPlatform, null);
});

test('a recruiting inbox is never the contact, even when it is the only one', () => {
  assert.equal(pickEmail(['jobs@a.example', 'hello@a.example'], 'https://a.example'), 'hello@a.example');
  assert.equal(pickEmail(['careers.uk@a.example', 'hr@a.example'], 'https://a.example'), null);
  assert.equal(pickEmail(['hrvoje@a.example'], 'https://a.example'), 'hrvoje@a.example', 'a person whose name starts with hr');
});

test("the business's own domain wins over the web designer's address in the footer", () => {
  assert.equal(pickEmail(['studio@designer.example', 'info@a.example'], 'https://www.a.example'), 'info@a.example');
});

test('image names with an @ in them are not emails', () => {
  assert.deepEqual(facts('<p>logo@2x.png hello@a.example</p>').emails, ['hello@a.example']);
});

test('a site is not read when it fails, is empty without JavaScript, or is not a page', async () => {
  const at = (r: () => Response) => reason(web({ 'https://a.example/': r }));
  assert.equal(await at(() => html(LONG)), 'read');
  assert.equal(await at(() => html(LONG, { status: 503 })), 'HTTP 503');
  assert.equal(await at(() => html('<div id="app"></div><script>' + 'x'.repeat(500) + '</script>')), 'almost no text without JavaScript');
  assert.equal(await at(() => new Response(LONG, { headers: { 'content-type': 'application/pdf' } })), 'not an HTML page');
});

test('an endless page is cut off instead of filling the memory', async () => {
  let sent = 0;
  const endless = () => new Response(new ReadableStream({ pull(c) { if (sent > 5e6) return c.close(); sent += 1e5; c.enqueue(new TextEncoder().encode(LONG.padEnd(1e5))); } }), { headers: { 'content-type': 'text/html' } });
  assert.equal(await reason(web({ 'https://a.example/': endless })), 'read');
  assert.ok(sent < 2e6, `${sent} bytes taken`);
});

test('if the contact page fails, the site counts as not read: the answer may be on that page', async () => {
  const w = web({ 'https://a.example/': () => html(LONG + '<a href="/contact">Contact</a>'), 'https://a.example/contact': () => html('', { status: 500 }) });
  assert.equal(await reason(w), 'HTTP 500');
});

test('at most three pages of a site are opened, and none on another site', async () => {
  const links = ['/contact', '/contact-2', '/contact-3', 'https://b.example/contact'].map(h => `<a href="${h}">Contact</a>`).join('');
  const page = () => html(LONG + links);
  const w = web(Object.fromEntries(['/', '/contact', '/contact-2', '/contact-3'].map(p => [`https://a.example${p}`, page])));
  assert.equal(await reason(w), 'read');
  assert.deepEqual(w.asked, ['https://a.example/robots.txt', 'https://a.example/', 'https://a.example/contact', 'https://a.example/contact-2']);
});

test('robots.txt: a refusal is respected, and a server error counts as one', async () => {
  const site = { 'https://a.example/': () => html(LONG) };
  const no = web({ ...site, 'https://a.example/robots.txt': () => new Response('User-agent: *\nDisallow: /') });
  assert.equal(await reason(no), 'robots.txt asks not to read it');
  assert.ok(!no.asked.includes('https://a.example/'), 'the page itself was never requested');
  assert.match(await reason(web({ ...site, 'https://a.example/robots.txt': () => new Response('', { status: 500 }) })), /robots/);
});

test('robots.txt: our own group replaces *, the longest rule wins, and wildcards work', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: other\nUser-agent: lead-scout-pipeline\nDisallow: /private # keep out\nAllow: /private/open\nDisallow: /*.pdf$');
  assert.deepEqual(['/', '/private/x', '/private/open/y', '/a.pdf', '/a.pdf?x'].map(p => mayRead(rules, p)), [true, false, true, false, true]);
  assert.ok(mayRead(parseRobots('User-agent: *\nDisallow:'), '/'), 'an empty Disallow forbids nothing');
});

test('a listing can not send the reader into a private network, directly or by redirect', async () => {
  for (const [host, ip] of [['a.example', '10.0.0.5'], ['a.example', '169.254.169.254'], ['a.example', '::1'], ['a.example', '::ffff:127.0.0.1']] as const) {
    const w = web({}, { [host]: ['1.1.1.1', ip] });
    assert.match(await reason(w), /robots|private/);
    assert.deepEqual(w.asked, [], ip);
  }
  const w = web({ 'https://a.example/': () => new Response(null, { status: 302, headers: { location: 'http://inside.example/' } }) }, { 'inside.example': ['192.168.1.1'] });
  assert.equal(await reason(w), 'points to a private address');
  assert.ok(!w.asked.some(u => u.includes('inside')));
  assert.equal(await reason(web({}), 'file:///etc/hosts'), 'not a web address (file:)');
});

test('public addresses are public', () => {
  assert.deepEqual(['8.8.8.8', '2606:4700::1', '172.15.0.1', '172.16.0.1', 'fe80::1', 'fd00::1', '2002:7f00:1::'].map(isPublic), [true, true, true, false, false, false, false]);
});

test('on 530 generated sites the reader opens the readable ones and finds exactly what each one was built with', async () => {
  let read = 0;
  for (const kind of ['service', 'shop', 'hospitality'] as Kind[]) for (let seed = 0; seed < 10; seed++) {
    const search = { area: { town: 'Eastmoor Quay', country: 'GB' }, sector: { name: 'Test', query: '', kind } };
    const g = generated(seed);
    await g.source(search);
    for (const { place, truth } of businesses(seed, search)) {
      if (!place.website) continue;
      const r = await readSite(place.website, cfg, g.web);
      assert.equal(r.ok, truth.site === 'ok', `${place.name}: ${truth.site}`);
      if (!r.ok) continue;
      read++;
      const f = r.facts;
      assert.deepEqual([!!f.booking, !!f.bookingPlatform, !!f.messaging, f.form, !!f.frontDeskAd, pickEmail(f.emails, place.website)], [truth.booking, truth.platform, truth.messaging, truth.form, truth.ad, truth.email], place.name);
    }
  }
  assert.ok(read > 300, `${read} sites read`);
});
