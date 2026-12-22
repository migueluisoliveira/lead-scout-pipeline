import { closeSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';

/** A crash halfway leaves the old file, never half of the new one. */
export function writeAtomic(path: string, text: string): void {
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
}

/** One run at a time: two at once would both see the same budget left. */
export async function withLock<T>(path: string, fn: () => Promise<T>): Promise<T> {
  try { closeSync(openSync(path, 'wx')); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    throw new Error(`another run is in progress (${path}). If it crashed, delete that file`);
  }
  try { return await fn(); } finally { rmSync(path, { force: true }); }
}
