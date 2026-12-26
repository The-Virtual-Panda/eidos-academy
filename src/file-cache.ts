// What each of the plugin's files parsed to, kept until the file changes. The host keeps a cache like this for its own
// files, but a plugin from outside imports only eidosmd/plugin, which does not offer it, so Academy keeps its own.
//
// A read stats the file and parses it again only when its stamp moved (modified time, change time, size, inode), so
// an edit from anywhere (the app, an editor, git, an agent) is seen by the next read without anyone telling the cache.
// A file system's clock can be as coarse as two seconds, so a file modified in the last few seconds is also read and
// compared by a hash of its text: two writes of the same length inside one clock tick still read as two versions.
//
// A parsed value is shared by every caller that reads the same file, so it is frozen: a caller that wants to change
// what it read builds a copy, and one that forgets gets an error instead of changing everyone's.
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const RACY_MS = 3_000;
// past this many files the ones read longest ago are let go, and parsed again if they are asked for
const LIMIT = 20_000;

type Outcome = { value: unknown } | { error: unknown };

interface Held {
  stamp: string;
  hash: string;
  // one file read two ways (by kind) keeps both
  parsed: Map<string, Outcome>;
}

const held = new Map<string, Held>();

const hashOf = (text: string): string => createHash('sha1').update(text).digest('hex');

export function deepFreeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const inner of Object.values(value)) deepFreeze(inner);
  return value;
}

// The file at `file` (an absolute path) as `parse` reads it, parsed again only when the file changed. `kind` names the
// parse, and carries anything else it depends on. A parse that throws throws again on every read until the file changes,
// as reading it afresh would; a file that is gone throws as reading it would.
export function cachedRead<T>(file: string, kind: string, parse: (text: string) => T): T {
  const stats = statSync(file, { throwIfNoEntry: false });
  if (!stats) {
    held.delete(file);
    throw Object.assign(new Error(`ENOENT: no such file or directory, open '${file}'`), { code: 'ENOENT', path: file });
  }
  const stamp = `${stats.mtimeMs}:${stats.ctimeMs}:${stats.size}:${stats.ino}`;
  let entry = held.get(file);
  let text: string | null = null;
  if (entry && entry.stamp === stamp && Date.now() - stats.mtimeMs < RACY_MS) {
    text = readFileSync(file, 'utf8');
    if (hashOf(text) !== entry.hash) entry = undefined;
  }
  if (!entry || entry.stamp !== stamp) {
    text ??= readFileSync(file, 'utf8');
    entry = { stamp, hash: hashOf(text), parsed: new Map() };
  }
  // read again moves it to the end, so the limit lets go of the one read longest ago
  held.delete(file);
  held.set(file, entry);
  if (held.size > LIMIT) {
    const oldest = held.keys().next();
    if (!oldest.done) held.delete(oldest.value);
  }
  let outcome = entry.parsed.get(kind);
  if (!outcome) {
    text ??= readFileSync(file, 'utf8');
    try {
      outcome = { value: deepFreeze(parse(text)) };
    } catch (cause) {
      outcome = { error: cause };
    }
    entry.parsed.set(kind, outcome);
  }
  if ('error' in outcome) throw outcome.error;
  return outcome.value as T;
}

// How many files are held, for the tests.
export const heldFiles = (): number => held.size;

// Lets go of every file, for the tests.
export function forgetAll(): void {
  held.clear();
}
