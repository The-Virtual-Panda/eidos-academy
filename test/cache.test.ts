// What a file parsed to is kept until the file changes (src/file-cache.ts): an edit from outside the app is seen by the
// next read, a file taken away reads as gone, and nobody changes what everyone shares. End to end, a request after an
// outside edit or a delete answers from the files as they are.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { pluginSandbox, type PluginSandbox } from 'eidosmd/plugin-testing';
import { cachedRead, forgetAll } from '../src/file-cache.ts';

const folder = mkdtempSync(path.join(tmpdir(), 'academy-cache-'));
let sandbox: PluginSandbox;

// a parse that counts how often it ran
function counted(): { parse: (text: string) => { words: string[] }; runs: () => number } {
  let runs = 0;
  return {
    parse: (text) => {
      runs += 1;
      return { words: text.split(' ') };
    },
    runs: () => runs,
  };
}

// a file whose modified time is long past, so the stamp alone decides
function writeOld(file: string, text: string): void {
  writeFileSync(file, text);
  const past = new Date(Date.now() - 60_000);
  utimesSync(file, past, past);
}

before(async () => {
  sandbox = await pluginSandbox('dist');
});
after(async () => {
  await sandbox.close();
  rmSync(folder, { recursive: true, force: true });
  forgetAll();
});

test('a file is parsed once until it changes', () => {
  const file = path.join(folder, 'once.txt');
  writeOld(file, 'one two');
  const { parse, runs } = counted();
  const first = cachedRead(file, 'words', parse);
  const second = cachedRead(file, 'words', parse);
  assert.equal(runs(), 1);
  assert.equal(first, second);
  assert.deepEqual(first.words, ['one', 'two']);
});

test('an edit from outside is seen by the next read, even one of the same length at the same modified time', () => {
  const file = path.join(folder, 'outside.txt');
  writeOld(file, 'aaa bbb');
  const { parse, runs } = counted();
  assert.deepEqual(cachedRead(file, 'words', parse).words, ['aaa', 'bbb']);
  const { mtime } = statSync(file);
  writeFileSync(file, 'ccc ddd');
  // an editor that keeps the modified time: the change time still moves
  utimesSync(file, mtime, mtime);
  assert.deepEqual(cachedRead(file, 'words', parse).words, ['ccc', 'ddd']);
  assert.equal(runs(), 2);
});

test('two writes of the same length inside one clock tick still read as two versions', () => {
  const file = path.join(folder, 'racy.txt');
  writeFileSync(file, 'xx yy');
  const { parse } = counted();
  assert.deepEqual(cachedRead(file, 'words', parse).words, ['xx', 'yy']);
  writeFileSync(file, 'zz ww');
  assert.deepEqual(cachedRead(file, 'words', parse).words, ['zz', 'ww']);
});

test('a file taken away reads as gone, and one put back reads as it now is', () => {
  const file = path.join(folder, 'gone.txt');
  writeOld(file, 'here now');
  const { parse } = counted();
  cachedRead(file, 'words', parse);
  rmSync(file);
  assert.throws(() => cachedRead(file, 'words', parse), { code: 'ENOENT' });
  writeOld(file, 'back again');
  assert.deepEqual(cachedRead(file, 'words', parse).words, ['back', 'again']);
});

test('a caller changing what it was given is refused, and the next read gets the file as it is', () => {
  const file = path.join(folder, 'shared.txt');
  writeOld(file, 'keep these');
  const { parse } = counted();
  const given = cachedRead(file, 'words', parse);
  assert.throws(() => given.words.push('more'), TypeError);
  assert.throws(() => {
    (given as { words: string[] }).words = [];
  }, TypeError);
  assert.deepEqual(cachedRead(file, 'words', parse).words, ['keep', 'these']);
});

test('a file that does not parse throws on every read until it is fixed', () => {
  const file = path.join(folder, 'broken.txt');
  writeOld(file, 'bad');
  const parse = (text: string): string => {
    if (text === 'bad') throw new Error('it does not read');
    return text;
  };
  assert.throws(() => cachedRead(file, 'checked', parse), /does not read/);
  assert.throws(() => cachedRead(file, 'checked', parse), /does not read/);
  writeOld(file, 'good');
  assert.equal(cachedRead(file, 'checked', parse), 'good');
});

test('one file read two ways keeps both', () => {
  const file = path.join(folder, 'two-ways.txt');
  writeOld(file, 'a b c');
  assert.equal(
    cachedRead(file, 'count', (text) => text.split(' ').length),
    3,
  );
  assert.equal(
    cachedRead(file, 'upper', (text) => text.toUpperCase()),
    'A B C',
  );
});

interface Overview {
  quizzes: Array<{ id: string; title: string }>;
}

test('a request after an outside edit or a delete answers from the files as they are', async () => {
  const made = await sandbox.run(['academy', 'quiz', 'new', 'Before the edit', '--json']);
  assert.equal(made.status, 0, made.stderr);
  const quiz = JSON.parse(made.stdout) as { id: string; path: string };
  const listed = await sandbox.route<Overview>('GET', 'overview');
  assert.equal(listed.quizzes.find((row) => row.id === quiz.id)?.title, 'Before the edit');

  // an editor changes the title, keeping the file's length and its modified time
  const file = path.join(sandbox.root, quiz.path);
  const { mtime } = statSync(file);
  const source = readFileSync(file, 'utf8');
  assert.match(source, /Before the edit/);
  writeFileSync(file, source.replaceAll('Before the edit', 'Afterward edit!'));
  utimesSync(file, mtime, mtime);
  const edited = await sandbox.route<Overview>('GET', 'overview');
  assert.equal(edited.quizzes.find((row) => row.id === quiz.id)?.title, 'Afterward edit!');
  const one = await sandbox.route<{ quiz: { title: string } }>('GET', 'quiz', { query: { id: quiz.id } });
  assert.equal(one.quiz.title, 'Afterward edit!');

  rmSync(file);
  const after = await sandbox.route<Overview>('GET', 'overview');
  assert.equal(
    after.quizzes.some((row) => row.id === quiz.id),
    false,
  );
  await assert.rejects(sandbox.route('GET', 'quiz', { query: { id: quiz.id } }), /no quiz/);
});

test('a write in a request is read back by the same request', async () => {
  const made = await sandbox.run(['academy', 'quiz', 'new', 'Written then read', '--json']);
  assert.equal(made.status, 0, made.stderr);
  const quiz = JSON.parse(made.stdout) as { id: string };
  // the route writes the question, then answers with the quiz read again
  const blank = await sandbox.route<{ id: string; prompt: string }>('POST', 'question/blank', { query: { id: quiz.id } });
  const saved = await sandbox.route<{ questions: Array<{ id: string; prompt: string }> }>('PUT', 'question', {
    query: { id: quiz.id },
    body: { question: { ...blank, prompt: 'Is it there?', options: ['Yes', 'No'], correct: [0] } },
  });
  assert.equal(saved.questions.find((held) => held.id === blank.id)?.prompt, 'Is it there?');
});
