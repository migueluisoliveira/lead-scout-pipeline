import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// This checks what is allowed, not what is forbidden: a public list of names to hide would give them away (ADR 006).
const FICTIONAL = [/^447700900\d{3}$/, /^44(113|114|116|117|131|151|161)4960\d{3}$/, /^1\d{3}55501\d{2}$/];
const KNOWN_HOSTS = ['github.com', 'places.googleapis.com', 'facebook.com', 'instagram.com', 'linktr.ee', 'google.com', 'wa.me', 'whatsapp.com', 'm.me', 't.me'];

export function strangers(text: string): string[] {
  const out: string[] = [];
  for (const [p] of text.matchAll(/(?<![\w.])(?:\+|00)\d[\d ()-]{7,}\d/g)) {
    const digits = p.replace(/\(0\)/g, '').replace(/\D/g, '').replace(/^00/, '');
    if (digits.length >= 10 && !FICTIONAL.some(re => re.test(digits))) out.push(p);
  }
  const hosts = [...text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi), ...text.matchAll(/[\w.+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/gi)];
  for (const [whole, h] of hosts) if (!/\.example$/i.test(h!) && h !== 'example.com' && !KNOWN_HOSTS.includes(h!.toLowerCase())) out.push(whole);
  for (const [id] of text.matchAll(/\bChIJ[\w-]{10,}/g)) out.push(id); // a real Google place id
  return out;
}

test('the check itself notices a real-looking phone, site, email and place id', () => {
  const fake = ['+44 7911 ' + '123456', 'https://velmo-dental.' + 'co.uk', 'info@velmo-dental.' + 'com', 'ChIJ' + 'x'.repeat(23)];
  for (const f of fake) assert.deepEqual(strangers(`see ${f} here`).length, 1, f);
  assert.deepEqual(strangers('+44 7700 900123, +1 202-555-0100, https://a.example, a@b.example'), []);
});

test('every phone, site, email and id in this repo is invented', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).trim().split('\n').filter(f => f !== 'package-lock.json');
  assert.ok(files.length > 20);
  for (const f of files) assert.deepEqual(strangers(readFileSync(f, 'utf8').replaceAll('logo@2x.png', '')), [], f);
});
