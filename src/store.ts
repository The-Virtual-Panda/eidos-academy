// The plugin's files: quizzes, decks, and courses in its own folder; official attempts and
// a signed-in person's study sessions in its workspace; practice attempts, the study sessions
// of nobody in particular, and the quizzes, decks, and courses kept just for one person in its
// local folder. Every write of a file others see goes through the host's one write path; what
// is in the local folder is this machine's alone.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { cachedRead, deepFreeze } from './file-cache.ts';
import { referenceLink } from './question.ts';
import { GUEST_FOLDER, guestAttempt, guestCopy, KEY_FOLDER, shareKey } from './share.ts';
import { HostError, type Host, type User } from 'eidosmd/plugin';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  accessOf,
  applyGrades,
  blankQuestion,
  CARDS_A_SESSION,
  drawId,
  askable,
  isDeckSource,
  parseAttempt,
  parseCourse,
  parseGrade,
  parseDeck,
  parseQuiz,
  parseReview,
  renderAttempt,
  renderCourse,
  renderDeck,
  renderGrade,
  renderQuiz,
  renderReview,
  slugify,
  type Attempt,
  type Card,
  type Course,
  type Deck,
  type Grade,
  type Person,
  type Question,
  type Quiz,
  type Review,
} from './model.ts';

export const COURSE_FILE = 'course.md';
const ENROLLMENTS_FILE = 'enrollments.yaml';
// a person's study sessions, one file each, beside their attempts
const REVIEWS_FOLDER = 'reviews';
const GRADES_FOLDER = 'grades';
// what the Quizzes plugin, Academy's name before 0.3.0, kept its files under
export const QUIZZES_OWNER = '@quizzes/quizzes';
const QUIZZES_WORKSPACE = '.eidos/plugins/quizzes';
// who a practice attempt is by while no user is selected
export const LOCAL_PERSON = 'local';
// the folder of the plugin's local folder that holds quizzes, decks, and courses kept just for
// the person on this machine, laid out as the plugin's own folder is (Academy REQ76)
const LOCAL_ITEMS = 'academy';

export interface ProjectPerson extends Person {
  name: string;
  email?: string | null;
  agent: boolean;
}

// Which parts of Academy the project has on, from its settings.
export interface Features {
  courses: boolean;
  quizzes: boolean;
  decks: boolean;
}

export interface Listed {
  quizzes: Quiz[];
  decks: Deck[];
  courses: Course[];
  // a file of the plugin's folder that would not read, and why
  problems: Array<{ path: string; message: string }>;
}

function posix(file: string): string {
  return file.split(path.sep).join('/');
}

function listDir(folder: string): string[] {
  try {
    return readdirSync(folder).sort();
  } catch {
    return [];
  }
}

// What one file of the plugin's folder reads as: a quiz, a deck, or why it does not read.
type ReadItem = { kind: 'quiz'; item: Quiz } | { kind: 'deck'; item: Deck } | { kind: 'problem'; message: string };

export type Placed = { kind: 'quiz'; item: Quiz } | { kind: 'deck'; item: Deck };

export class Store {
  constructor(private readonly host: Host) {}

  // What one request has read while it answers, so each file and listing is read once a request however often its
  // rules ask. Null outside a pass: a command, and the next request, read the files as they are.
  private memo: Map<string, unknown> | null = null;

  // Runs `answer` with what it reads kept until it returns. Only its synchronous part is covered, so what a promise
  // does after its first wait reads afresh; a write drops what was kept, so nothing after it reads what was there before.
  pass<T>(answer: () => T): T {
    if (this.memo) return answer();
    this.memo = new Map();
    try {
      return answer();
    } finally {
      this.memo = null;
    }
  }

  private once<T>(key: string, read: () => T): T {
    if (!this.memo) return read();
    if (this.memo.has(key)) return this.memo.get(key) as T;
    const value = read();
    this.memo.set(key, value);
    return value;
  }

  private changed(): void {
    this.memo?.clear();
  }

  private context(): ReturnType<Host['context']> {
    return this.once('context', () => this.host.context());
  }

  get root(): string {
    return this.context().root;
  }

  // the folder the framework declares as the plugin's, whatever the owner named it
  folderName(): string {
    const declared = this.context().framework.folders.find((folder) => folder.ownedBy === '@academy/academy');
    return declared?.name ?? 'academy';
  }

  private abs(rel: string): string {
    return path.join(this.root, rel);
  }

  private get workspaceRel(): string {
    return posix(path.relative(this.root, this.host.workspace));
  }

  // where the quizzes, decks, and courses kept just for this person live, root-relative
  localFolder(): string {
    return `${this.workspaceRel}/local/${LOCAL_ITEMS}`;
  }

  private isLocal(rel: string): boolean {
    return rel.startsWith(`${this.localFolder()}/`);
  }

  // A file of the plugin's own folder goes through the host's one write path, so others get it;
  // one in the local folder is written straight to this machine and goes nowhere.
  private async write(rel: string, text: string): Promise<void> {
    this.changed();
    mkdirSync(path.dirname(this.abs(rel)), { recursive: true });
    if (this.isLocal(rel)) writeFileSync(this.abs(rel), text);
    else await this.host.writeFile(rel, text);
  }

  // ---- reading ------------------------------------------------------------------

  list(): Listed {
    return this.once('list', () => this.listAfresh());
  }

  private listAfresh(): Listed {
    const quizzes: Quiz[] = [];
    const decks: Deck[] = [];
    const courses: Course[] = [];
    const problems: Listed['problems'] = [];
    for (const [folder, local] of [
      [this.folderName(), false],
      [this.localFolder(), true],
    ] as const)
      this.readFolder(folder, local, { quizzes, decks, courses, problems });
    const byRank = (a: { rank: number; title: string }, b: { rank: number; title: string }): number => a.rank - b.rank || a.title.localeCompare(b.title);
    quizzes.sort(byRank);
    decks.sort(byRank);
    courses.sort((a, b) => a.title.localeCompare(b.title));
    // shared by everything one request asks, so nobody sorts or changes it in place
    return deepFreeze({ quizzes, decks, courses, problems });
  }

  // One folder of quizzes, decks, and courses: the plugin's own, or the local one, laid out alike.
  private readFolder(folder: string, local: boolean, into: Listed): void {
    const { quizzes, decks, courses, problems } = into;
    const readQuiz = (rel: string, course: string | null): void => {
      // what the file holds depends on the course its folder is, so the course is part of the parse's name
      const read = (): ReadItem =>
        cachedRead(this.abs(rel), `item:${course ?? ''}`, (source) => {
          const deck = isDeckSource(source);
          try {
            return deck ? { kind: 'deck', item: parseDeck(source, rel, course) } : { kind: 'quiz', item: parseQuiz(source, rel, course) };
          } catch (cause) {
            return { kind: 'problem', message: `this ${deck ? 'deck' : 'quiz'} does not read: ${cause instanceof Error ? cause.message : String(cause)}` };
          }
        });
      let held: ReadItem;
      try {
        held = read();
      } catch (cause) {
        held = { kind: 'problem', message: `this quiz does not read: ${cause instanceof Error ? cause.message : String(cause)}` };
      }
      if (held.kind === 'deck') decks.push({ ...held.item, local });
      else if (held.kind === 'quiz') quizzes.push({ ...held.item, local });
      else problems.push({ path: rel, message: held.message });
    };
    for (const name of listDir(this.abs(folder))) {
      const rel = `${folder}/${name}`;
      if (name.startsWith('.')) continue;
      const stats = statSync(this.abs(rel));
      if (stats.isFile()) {
        if (name.endsWith('.md')) readQuiz(rel, null);
        continue;
      }
      if (!stats.isDirectory()) continue;
      let course: Course | null = null;
      if (existsSync(this.abs(`${rel}/${COURSE_FILE}`))) {
        try {
          const parsed = cachedRead(this.abs(`${rel}/${COURSE_FILE}`), 'course', (source) => parseCourse(source, `${rel}/${COURSE_FILE}`));
          course = { ...parsed, local };
          courses.push(course);
        } catch (cause) {
          problems.push({ path: `${rel}/${COURSE_FILE}`, message: `this course does not read: ${cause instanceof Error ? cause.message : String(cause)}` });
        }
      } else {
        problems.push({ path: rel, message: `this folder has no ${COURSE_FILE}, so its quizzes and decks are in no course` });
      }
      for (const inner of listDir(this.abs(rel))) {
        if (inner === COURSE_FILE || !inner.endsWith('.md')) continue;
        readQuiz(`${rel}/${inner}`, course?.id ?? null);
      }
    }
  }

  quiz(id: string): Quiz {
    const found = this.list().quizzes.find((quiz) => quiz.id.toLowerCase() === id.toLowerCase());
    if (!found) throw new HostError(404, `no quiz ${id}; eidos academy list shows them`);
    return found;
  }

  deck(id: string): Deck {
    const found = this.list().decks.find((deck) => deck.id.toLowerCase() === id.toLowerCase());
    if (!found) throw new HostError(404, `no deck ${id}; eidos academy list shows them`);
    return found;
  }

  course(id: string): Course {
    const found = this.list().courses.find((course) => course.id.toLowerCase() === id.toLowerCase());
    if (!found) throw new HostError(404, `no course ${id}; eidos academy course list shows them`);
    return found;
  }

  // A course's quizzes and decks in its order, which the two share.
  inCourse(course: string | null): Placed[] {
    const listed = this.list();
    return [...listed.quizzes.map((quiz) => ({ kind: 'quiz' as const, item: quiz })), ...listed.decks.map((deck) => ({ kind: 'deck' as const, item: deck }))]
      .filter((placed) => placed.item.course === course)
      .sort((a, b) => a.item.rank - b.item.rank || a.item.title.localeCompare(b.item.title));
  }

  // ---- people -------------------------------------------------------------------

  // The host hands a plugin the user this machine acts as, not the list of them, so the
  // list is read from the file `eidos users` keeps.
  people(): readonly ProjectPerson[] {
    return this.once('people', () => {
      try {
        return cachedRead(this.abs('.eidos/plugins/eidosmd/settings.yaml'), 'people', (text) => {
          const settings = parseYaml(text) as { users?: Array<Record<string, unknown>> } | null;
          return (settings?.users ?? []).map((user) => ({
            name: String(user['name'] ?? ''),
            email: typeof user['email'] === 'string' ? user['email'] : null,
            alias: typeof user['alias'] === 'string' && user['alias'] !== '' ? user['alias'] : null,
            owner: user['owner'] === true,
            agent: user['agent'] === true,
          }));
        });
      } catch {
        return [];
      }
    });
  }

  gitIdentity(): { name: string; email: string | null } | null {
    return this.once('git', () => this.gitIdentityAfresh());
  }

  private gitIdentityAfresh(): { name: string; email: string | null } | null {
    const read = (key: string): string | null => {
      const run = spawnSync('git', ['config', key], { cwd: this.root, encoding: 'utf8' });
      return run.status === 0 ? run.stdout.trim() || null : null;
    };
    const name = read('user.name');
    return name ? { name, email: read('user.email') } : null;
  }

  // The person here as Eidos knows them, by the account they are signed in with on an online project. An Eidos before 0.37.0
  // answers only the user this machine acts as.
  private personHere(): User | null {
    return this.once('person', () => (typeof this.host.person === 'function' ? this.host.person() : this.host.actingUser()));
  }

  // Who a new quiz, deck, or course is by when nobody is named: the person acting, and for an agent, the person it works for.
  private creator(): string | null {
    const me = this.me();
    if (me && !me.agent) return me.alias;
    return this.personHere()?.alias ?? me?.alias ?? null;
  }

  // An alias's name for the page: the listed user's, else the person here when it is theirs.
  nameOf(alias: string): string {
    const listed = this.people().find((person) => person.alias === alias);
    if (listed) return listed.name;
    const here = this.personHere();
    return here?.alias === alias ? here.name : alias;
  }

  // Who a command or the page acts for, as the core signs a comment: the user a process
  // names (never the page's, since the server's environment is not the person at the page),
  // else the one this machine acts as, else the git identity matched to a listed user.
  me(): ProjectPerson | null {
    return this.once('me', () => this.meAfresh());
  }

  private meAfresh(): ProjectPerson | null {
    const people = this.people();
    const find = (key: string): ProjectPerson | null => people.find((person) => person.alias === key || person.name === key) ?? null;
    if (!this.host.serving) {
      const named = process.env['EIDOS_USER']?.trim();
      if (named) return find(named);
    }
    const here = this.personHere();
    if (here) {
      const listed = (here.alias && find(here.alias)) || find(here.name);
      return listed ?? { name: here.name, email: here.email, alias: here.alias, owner: false, agent: here.agent === true };
    }
    const identity = this.gitIdentity();
    if (!identity) return null;
    return people.find((person) => (identity.email !== null && person.email === identity.email) || person.name === identity.name) ?? null;
  }

  // Who someone counts as for what the page shows and who may change a thing (Academy REQ23).
  access(): Person {
    return accessOf(
      this.me(),
      this.people().some((person) => person.owner),
    );
  }

  // Why this person can't sign an official attempt or an enrollment, or null when they can.
  cannotSign(what: 'An official attempt' | 'Enrolling' | 'Grading' = 'An official attempt'): string | null {
    const me = this.me();
    if (me?.agent) return what === 'Enrolling' ? 'Only people enroll in a course' : 'Only people take quizzes';
    if (me?.alias || this.gitIdentity()) return null;
    return `${what} needs a name: pick who you are in the project, or set your git name`;
  }

  // Who signs an official attempt or an enrollment: the person acting, added to the project's
  // users the first time they need to be (Academy REQ18).
  signer(what: 'An official attempt' | 'Enrolling' | 'Grading' = 'An official attempt'): ProjectPerson {
    const me = this.me();
    if (me) {
      if (me.agent) throw new HostError(403, what === 'Enrolling' ? 'only people enroll in a course, so an agent has no progress' : 'only people take quizzes, so an agent has no official attempts');
      if (me.alias) return me;
    }
    const identity = this.gitIdentity();
    if (!identity) throw new HostError(400, `${what.toLowerCase()} needs a name: pick who you are in the project, or set your git name`);
    this.changed();
    const { user } = this.host.addPerson({ name: identity.name, email: identity.email });
    if (!user.alias) throw new HostError(400, `${user.name} has no alias to sign an attempt with; give them one in the project's users`);
    return { name: user.name, alias: user.alias, owner: user.owner === true, agent: false };
  }

  // Whose a practice attempt is. It stays on this machine, so it needs no name to be kept.
  practiceBy(): string {
    const me = this.me();
    if (me?.agent) throw new HostError(403, 'only people take quizzes, so an agent has no attempts');
    return me?.alias ?? LOCAL_PERSON;
  }

  // ---- what Academy offers here -------------------------------------------------

  // The parts of Academy the project keeps on. A course is made of quizzes, so courses on keep quizzes on.
  features(): Features {
    return this.once('features', () => this.featuresAfresh());
  }

  private featuresAfresh(): Features {
    const on = (name: keyof Features): boolean => this.host.settings().get(name) !== false;
    const courses = on('courses');
    return { courses, quizzes: courses || on('quizzes'), decks: on('decks') };
  }

  private requireFeature(name: keyof Features): void {
    if (!this.features()[name]) throw new HostError(409, `${name} are off in this project's Academy settings`);
  }

  // ---- writing quizzes and courses ---------------------------------------------

  private freePath(folder: string, title: string, except: string | null = null): string {
    const stem = slugify(title);
    for (let turn = 1; ; turn += 1) {
      const rel = `${folder}/${stem}${turn === 1 ? '' : `-${turn}`}.md`;
      if (rel === except || !existsSync(this.abs(rel))) return rel;
    }
  }

  async saveQuiz(quiz: Quiz): Promise<void> {
    await this.write(quiz.path, renderQuiz(quiz));
    // a quiz shared by a public link: its link follows it (Academy REQ68)
    if (!quiz.local && existsSync(this.abs(this.sharePaths(quiz.id).guest))) await this.writeShare(this.quiz(quiz.id));
  }

  // ---- a quiz's public link (Academy REQ68) ------------------------------------------------

  sharePaths(quizId: string): { guest: string; key: string } {
    return { guest: `${this.workspaceRel}/${GUEST_FOLDER}/${quizId}.json`, key: `${this.workspaceRel}/${KEY_FOLDER}/${quizId}.json` };
  }

  // The guest copy and the key, written as the quiz stands; each only when it changed, so a link is told of a real change.
  async writeShare(quiz: Quiz): Promise<{ guest: string; key: string }> {
    const paths = this.sharePaths(quiz.id);
    const course = quiz.course ? (this.list().courses.find((held) => held.id === quiz.course)?.title ?? null) : null;
    const titles = new Map(
      this.sectionsOf(quiz.questions.map((question) => referenceLink(question.reference)).flatMap((link) => (link?.kind === 'blueprint' ? [link.id] : []))).map((held) => [held.id, held.title]),
    );
    const asked = askable(quiz);
    const files: Array<[string, unknown]> = [
      [paths.guest, guestCopy(quiz, asked, course)],
      [paths.key, shareKey(asked, (id) => titles.get(id) ?? null)],
    ];
    for (const [rel, value] of files) {
      const text = `${JSON.stringify(value, null, 2)}\n`;
      if (existsSync(this.abs(rel)) && readFileSync(this.abs(rel), 'utf8') === text) continue;
      mkdirSync(path.dirname(this.abs(rel)), { recursive: true });
      await this.host.writeFile(rel, text);
    }
    return paths;
  }

  // The quiz a file of the plugin's folder holds, or null for a deck, a course, or anything else.
  quizAt(rel: string): Quiz | null {
    if (!rel.endsWith('.md') || !rel.startsWith(`${this.folderName()}/`) || path.posix.basename(rel) === COURSE_FILE || !existsSync(this.abs(rel))) return null;
    try {
      const source = readFileSync(this.abs(rel), 'utf8');
      return isDeckSource(source) ? null : this.quiz(parseQuiz(source, rel, null).id);
    } catch {
      return null;
    }
  }

  private courseFolder(courseId: string | null, local: boolean): string {
    if (courseId === null) return local ? this.localFolder() : this.folderName();
    return path.posix.dirname(this.course(courseId).path);
  }

  // A course and its quizzes and decks are all one person's or all the project's (Academy REQ79).
  private sameSide(courseId: string | null, local: boolean, what: string): void {
    if (courseId === null) return;
    const course = this.course(courseId);
    if (course.local !== local)
      throw new HostError(
        409,
        course.local
          ? `${course.title} is just yours, so it holds only ${what}s kept just for you`
          : `${course.title} is the project's, so a ${what} kept just for you can't go in it; share the ${what} with the project first`,
      );
  }

  private nextRank(courseId: string | null): number {
    const ranked = this.inCourse(courseId).filter((placed) => placed.item.rank !== Number.MAX_SAFE_INTEGER);
    return Math.max(0, ...ranked.map((placed) => placed.item.rank)) + 1;
  }

  async createQuiz(input: { closed?: boolean; title: string; draws_from?: string[]; course?: string | null; created_by?: string | null; rank?: number | null; local?: boolean }): Promise<Quiz> {
    const title = input.title.trim();
    if (!title) throw new HostError(400, 'a quiz needs a title');
    this.requireFeature('quizzes');
    const listed = this.list();
    const course = input.course ?? null;
    const local = input.local ?? (course !== null && this.course(course).local);
    this.sameSide(course, local, 'quiz');
    const quiz: Quiz = {
      id: drawId(
        'Q-',
        [...listed.quizzes, ...listed.decks].map((held) => held.id),
      ),
      title,
      draws_from: input.draws_from ?? [],
      created_by: input.created_by === undefined ? this.creator() : input.created_by,
      proctors: [],
      // nothing to ask yet, whatever the file comes to say
      status: 'closed',
      closed: input.closed ?? false,
      rank: this.nextRank(course),
      course,
      shuffle_questions: true,
      shuffle_options: true,
      guest_name: 'required',
      questions: [],
      path: this.freePath(this.courseFolder(course, local), title),
      local,
    };
    await this.saveQuiz(quiz);
    if (input.rank !== undefined && input.rank !== null && course !== null) await this.place(quiz.id, input.rank);
    return this.quiz(quiz.id);
  }

  // Moving a quiz moves its file; its id and its results stay (Academy REQ25).
  async moveQuiz(id: string, course: string | null): Promise<Quiz> {
    const quiz = this.quiz(id);
    if (quiz.course === course) return quiz;
    this.sameSide(course, quiz.local, 'quiz');
    const moved: Quiz = { ...quiz, course, rank: this.nextRank(course), path: this.freePath(this.courseFolder(course, quiz.local), quiz.title) };
    renameSync(this.abs(quiz.path), this.abs(moved.path));
    this.changed();
    await this.saveQuiz(moved);
    return moved;
  }

  // Puts a quiz or a deck at a 1-based place in its course, renumbering the course's ranks
  // so a reorder never renames a file.
  async place(id: string, place: number): Promise<void> {
    const placed = this.placed(id);
    const others = this.inCourse(placed.item.course).filter((held) => held.item.id !== placed.item.id);
    const at = Math.max(0, Math.min(others.length, Math.floor(place) - 1));
    others.splice(at, 0, placed);
    await this.writeOrder(others);
  }

  async reorder(course: string, ids: string[]): Promise<void> {
    const inCourse = this.inCourse(course);
    const byId = new Map(inCourse.map((placed) => [placed.item.id, placed]));
    const ordered = ids.flatMap((id) => byId.get(id) ?? []);
    await this.writeOrder([...ordered, ...inCourse.filter((placed) => !ids.includes(placed.item.id))]);
  }

  private placed(id: string): Placed {
    const quiz = this.list().quizzes.find((held) => held.id.toLowerCase() === id.toLowerCase());
    return quiz ? { kind: 'quiz', item: quiz } : { kind: 'deck', item: this.deck(id) };
  }

  private async writeOrder(items: Placed[]): Promise<void> {
    for (const [index, placed] of items.entries()) {
      if (placed.item.rank === index + 1) continue;
      if (placed.kind === 'quiz') await this.saveQuiz({ ...placed.item, rank: index + 1 });
      else await this.saveDeck({ ...placed.item, rank: index + 1 });
    }
  }

  removeQuiz(id: string): Quiz {
    const quiz = this.quiz(id);
    rmSync(this.abs(quiz.path));
    this.changed();
    return quiz;
  }

  async createCourse(input: { title: string; description?: string; created_by?: string | null; content?: string[]; study_plan?: string[]; local?: boolean }): Promise<Course> {
    const title = input.title.trim();
    if (!title) throw new HostError(400, 'a course needs a title');
    this.requireFeature('courses');
    const listed = this.list();
    const local = input.local ?? false;
    const folder = this.freeFolder(local ? this.localFolder() : this.folderName(), title);
    const course: Course = {
      id: drawId(
        'C-',
        listed.courses.map((held) => held.id),
      ),
      title,
      description: input.description ?? '',
      created_by: input.created_by === undefined ? this.creator() : input.created_by,
      content: input.content ?? [],
      study_plan: input.study_plan ?? [],
      path: `${folder}/${COURSE_FILE}`,
      local,
    };
    await this.write(course.path, renderCourse(course));
    return course;
  }

  private freeFolder(base: string, title: string): string {
    const stem = slugify(title);
    let folder = `${base}/${stem}`;
    for (let turn = 2; existsSync(this.abs(folder)); turn += 1) folder = `${base}/${stem}-${turn}`;
    return folder;
  }

  async saveCourse(course: Course): Promise<void> {
    await this.write(course.path, renderCourse(course));
  }

  // A course goes and its quizzes and decks stay, as one-offs (Academy REQ28).
  async removeCourse(id: string): Promise<{ course: Course; quizzes: number; decks: number }> {
    const course = this.course(id);
    const listed = this.list();
    const quizzes = listed.quizzes.filter((quiz) => quiz.course === course.id);
    const decks = listed.decks.filter((deck) => deck.course === course.id);
    for (const quiz of quizzes) await this.moveQuiz(quiz.id, null);
    for (const deck of decks) await this.moveDeck(deck.id, null);
    rmSync(this.abs(path.posix.dirname(course.path)), { recursive: true });
    this.changed();
    return { course, quizzes: quizzes.length, decks: decks.length };
  }

  // ---- sharing what was kept just for one person, and keeping it again (Academy REQ80) ----

  // Moves a quiz, a deck, or a course with everything in it to the other side: from this machine
  // into the plugin's own folder, or back. Ids stay, so every attempt and session still names
  // what it was of. A quiz or a deck leaving a course on the other side stands alone.
  async moveAcross(id: string, toLocal: boolean, createdBy: string | null | undefined): Promise<{ kind: 'quiz' | 'deck' | 'course'; id: string; moved: number }> {
    const listed = this.list();
    const course = listed.courses.find((held) => held.id.toLowerCase() === id.toLowerCase());
    const base = toLocal ? this.localFolder() : this.folderName();
    const owner = <T extends { created_by: string | null }>(thing: T): T => (createdBy === undefined ? thing : { ...thing, created_by: createdBy });
    if (course) {
      if (course.local === toLocal) return { kind: 'course', id: course.id, moved: 0 };
      const folder = this.freeFolder(base, course.title);
      const from = path.posix.dirname(course.path);
      await this.write(`${folder}/${COURSE_FILE}`, renderCourse(owner({ ...course, path: `${folder}/${COURSE_FILE}`, local: toLocal })));
      const inside = this.inCourse(course.id);
      for (const placed of inside) {
        const rel = `${folder}/${path.posix.basename(placed.item.path)}`;
        if (placed.kind === 'quiz') await this.write(rel, renderQuiz(owner({ ...placed.item, path: rel, local: toLocal })));
        else await this.write(rel, renderDeck(owner({ ...placed.item, path: rel, local: toLocal })));
      }
      rmSync(this.abs(from), { recursive: true });
      this.changed();
      return { kind: 'course', id: course.id, moved: inside.length };
    }
    const placed = this.placed(id);
    if (placed.item.local === toLocal) return { kind: placed.kind, id: placed.item.id, moved: 0 };
    const rel = this.freePath(base, placed.item.title);
    const item = owner({ ...placed.item, course: null, rank: Number.MAX_SAFE_INTEGER, path: rel, local: toLocal });
    await this.write(rel, placed.kind === 'quiz' ? renderQuiz(item as Quiz) : renderDeck(item as Deck));
    rmSync(this.abs(placed.item.path));
    this.changed();
    return { kind: placed.kind, id: placed.item.id, moved: 1 };
  }

  // ---- decks and their cards ------------------------------------------------------

  async saveDeck(deck: Deck): Promise<void> {
    await this.write(deck.path, renderDeck(deck));
  }

  async createDeck(input: {
    closed?: boolean;
    title: string;
    draws_from?: string[];
    course?: string | null;
    created_by?: string | null;
    rank?: number | null;
    made_from?: string | null;
    cards?: Card[];
    local?: boolean;
  }): Promise<Deck> {
    const title = input.title.trim();
    if (!title) throw new HostError(400, 'a deck needs a title');
    this.requireFeature('decks');
    const listed = this.list();
    const course = input.course ?? null;
    const local = input.local ?? (course !== null && this.course(course).local);
    this.sameSide(course, local, 'deck');
    const deck: Deck = {
      id: drawId(
        'F-',
        [...listed.quizzes, ...listed.decks].map((held) => held.id),
      ),
      title,
      draws_from: input.draws_from ?? [],
      made_from: input.made_from ?? null,
      created_by: input.created_by === undefined ? this.creator() : input.created_by,
      proctors: [],
      status: 'closed',
      closed: input.closed ?? false,
      rank: this.nextRank(course),
      course,
      per_session: CARDS_A_SESSION,
      cards: input.cards ?? [],
      path: this.freePath(this.courseFolder(course, local), title),
      local,
    };
    await this.saveDeck(deck);
    if (input.rank !== undefined && input.rank !== null && course !== null) await this.place(deck.id, input.rank);
    return this.deck(deck.id);
  }

  // Moving a deck moves its file; its id and everyone's sessions with it stay.
  async moveDeck(id: string, course: string | null): Promise<Deck> {
    const deck = this.deck(id);
    if (deck.course === course) return deck;
    this.sameSide(course, deck.local, 'deck');
    const moved: Deck = { ...deck, course, rank: this.nextRank(course), path: this.freePath(this.courseFolder(course, deck.local), deck.title) };
    renameSync(this.abs(deck.path), this.abs(moved.path));
    this.changed();
    await this.saveDeck(moved);
    return moved;
  }

  removeDeck(id: string): Deck {
    const deck = this.deck(id);
    rmSync(this.abs(deck.path));
    this.changed();
    return deck;
  }

  newCardId(deck: Pick<Deck, 'cards'>, taken: string[] = []): string {
    return drawId('c-', [...deck.cards.map((card) => card.id), ...taken]).toLowerCase();
  }

  blankCard(deck: Deck): Card {
    return { id: this.newCardId(deck), front: '', back: '', reference: '' };
  }

  // ---- questions ------------------------------------------------------------------

  newQuestionId(quiz: Quiz): string {
    return drawId(
      'q-',
      quiz.questions.map((question) => question.id),
    ).toLowerCase();
  }

  blankQuestion(quiz: Quiz, type: Question['type'] = 'choice'): Question {
    return blankQuestion(this.newQuestionId(quiz), type);
  }

  // ---- attempts --------------------------------------------------------------------

  private attemptsIn(folder: string): readonly Attempt[] {
    return this.once(`attempts:${folder}`, () => this.attemptsAfresh(folder));
  }

  private attemptsAfresh(folder: string): readonly Attempt[] {
    const attempts: Attempt[] = [];
    for (const person of listDir(folder)) {
      const held = path.join(folder, person);
      if (!statSync(held).isDirectory()) continue;
      for (const name of listDir(held)) {
        if (!name.endsWith('.yaml') || name === 'sessions.yaml' || name === ENROLLMENTS_FILE) continue;
        try {
          attempts.push(cachedRead(path.join(held, name), 'attempt', parseAttempt));
        } catch {
          // a file that does not read is reported by the check, and left out of every sum
        }
      }
    }
    return Object.freeze(attempts);
  }

  // official attempts, everyone's, with every grade given to their written answers
  officialAttempts(quiz?: string): Attempt[] {
    return [...this.once(`official:${quiz ?? ''}`, () => this.officialAfresh(quiz))];
  }

  private officialAfresh(quiz?: string): readonly Attempt[] {
    const all = this.attemptsIn(path.join(this.host.workspace, 'results'));
    const attempts = quiz ? all.filter((attempt) => attempt.quiz === quiz) : all;
    if (!attempts.some((attempt) => attempt.answers.some((answer) => answer.question.type === 'written'))) return attempts;
    const grades = this.grades(quiz);
    return attempts.map((attempt) => applyGrades(attempt, grades));
  }

  // Guests' attempts at a quiz from its public links, newest first, with their written answers' grades (Academy REQ72, REQ74).
  // A host before share links has none.
  guestAttempts(quizId: string): Attempt[] {
    if (typeof this.host.submissions !== 'function') return [];
    const quiz = this.quiz(quizId);
    const attempts = this.host.submissions().flatMap((submission) => guestAttempt(submission, quiz) ?? []);
    const grades = attempts.some((attempt) => attempt.answers.some((answer) => answer.question.type === 'written')) ? this.grades(quizId) : [];
    return attempts.map((attempt) => applyGrades(attempt, grades)).sort((a, b) => b.completed_at.localeCompare(a.completed_at));
  }

  // A guest's attempt taken out, or every one that came through one link (REQ73).
  removeGuestAttempts(quizId: string, which: { submission: string } | { link: string }): number {
    let removed = 0;
    for (const attempt of this.guestAttempts(quizId)) {
      const guest = attempt.guest;
      if (!guest || ('link' in which ? guest.link !== which.link : attempt.id !== which.submission)) continue;
      this.host.removeSubmission({ link: guest.link, id: guest.submission });
      removed += 1;
    }
    return removed;
  }

  // ---- grades of written answers (Academy REQ66) -----------------------------------------

  grades(quiz?: string): Grade[] {
    return [...this.once(`grades:${quiz ?? ''}`, () => this.gradesAfresh(quiz))];
  }

  private gradesAfresh(quiz?: string): readonly Grade[] {
    const grades: Grade[] = [];
    const results = path.join(this.host.workspace, 'results');
    for (const person of listDir(results)) {
      const folder = path.join(results, person, GRADES_FOLDER);
      if (!existsSync(folder) || !statSync(folder).isDirectory()) continue;
      for (const name of listDir(folder)) {
        if (!name.endsWith('.yaml')) continue;
        try {
          const grade = cachedRead(path.join(folder, name), 'grade', parseGrade);
          if (!quiz || grade.quiz === quiz) grades.push(grade);
        } catch {
          // a file that does not read is left out, as an attempt is
        }
      }
    }
    return Object.freeze(grades);
  }

  newGradeId(): string {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:.TZ]/g, '')
      .slice(0, 14);
    return drawId(`g-${stamp}-`).toLowerCase();
  }

  async saveGrade(grade: Grade): Promise<void> {
    this.changed();
    await this.host.writeFile(`${this.workspaceRel}/results/${grade.by}/${GRADES_FOLDER}/${grade.id}.yaml`, renderGrade(grade));
  }

  // practice attempts, this machine's
  practiceAttempts(quiz?: string): Attempt[] {
    const attempts = this.attemptsIn(path.join(this.host.workspace, 'local', 'results'));
    return quiz ? attempts.filter((attempt) => attempt.quiz === quiz) : [...attempts];
  }

  // Deletes practice attempts from this machine; official ones are the project's and stay.
  removePractice(attempts: Attempt[]): void {
    this.changed();
    for (const attempt of attempts) rmSync(path.join(this.host.workspace, 'local', 'results', attempt.by, `${attempt.id}.yaml`));
  }

  newAttemptId(): string {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:.TZ]/g, '')
      .slice(0, 14);
    return drawId(`a-${stamp}-`).toLowerCase();
  }

  async saveAttempt(attempt: Attempt): Promise<void> {
    this.changed();
    if (attempt.kind === 'official') {
      await this.host.writeFile(`${this.workspaceRel}/results/${attempt.by}/${attempt.id}.yaml`, renderAttempt(attempt));
      return;
    }
    const folder = path.join(this.host.workspace, 'local', 'results', attempt.by);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, `${attempt.id}.yaml`), renderAttempt(attempt));
  }

  // ---- study sessions with a deck -----------------------------------------------------

  private reviewsIn(folder: string, shared: boolean): ReadonlyArray<Review & { shared: boolean }> {
    return this.once(`reviews:${shared}:${folder}`, () => this.reviewsAfresh(folder, shared));
  }

  private reviewsAfresh(folder: string, shared: boolean): ReadonlyArray<Review & { shared: boolean }> {
    const reviews: Array<Review & { shared: boolean }> = [];
    for (const person of listDir(folder)) {
      const held = shared ? path.join(folder, person, REVIEWS_FOLDER) : path.join(folder, person);
      for (const name of listDir(held)) {
        if (!name.endsWith('.yaml')) continue;
        try {
          reviews.push({ ...cachedRead(path.join(held, name), 'review', parseReview), shared });
        } catch {
          // a file that does not read is left out of every sum
        }
      }
    }
    return deepFreeze(reviews);
  }

  // A person's sessions with a deck: those committed under their name, and this machine's own
  // under their name or nobody's. Nobody else's are read for anything this person is shown.
  reviewsOf(alias: string | null, deck?: string): Array<Review & { shared: boolean }> {
    const shared = alias ? this.reviewsIn(path.join(this.host.workspace, 'results'), true).filter((review) => review.by === alias) : [];
    const local = this.reviewsIn(path.join(this.host.workspace, 'local', REVIEWS_FOLDER), false).filter((review) => review.by === LOCAL_PERSON || review.by === alias);
    const all = [...shared, ...local];
    return deck ? all.filter((review) => review.deck === deck) : all;
  }

  // Everyone whose sessions with a deck are kept with the project.
  studiedBy(deck: string): string[] {
    return [
      ...new Set(
        this.reviewsIn(path.join(this.host.workspace, 'results'), true)
          .filter((review) => review.deck === deck)
          .map((review) => review.by),
      ),
    ];
  }

  newReviewId(): string {
    const stamp = new Date()
      .toISOString()
      .replace(/[-:.TZ]/g, '')
      .slice(0, 14);
    return drawId(`r-${stamp}-`).toLowerCase();
  }

  // Someone signed in keeps their sessions with the project, so where they are in a deck follows
  // them to any machine; with nobody selected, they stay on this one.
  async saveReview(review: Review, shared: boolean): Promise<void> {
    this.changed();
    if (shared) {
      await this.host.writeFile(`${this.workspaceRel}/results/${review.by}/${REVIEWS_FOLDER}/${review.id}.yaml`, renderReview(review));
      return;
    }
    const folder = path.join(this.host.workspace, 'local', REVIEWS_FOLDER, review.by);
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, `${review.id}.yaml`), renderReview(review));
  }

  // Who a study session is by, and whether it is committed: a person with a name in the
  // project, else nobody in particular on this machine. An agent never studies.
  studier(): { by: string; shared: boolean } {
    const me = this.me();
    if (me?.agent) throw new HostError(403, 'only people study, so an agent has no study sessions');
    return me?.alias ? { by: me.alias, shared: true } : { by: LOCAL_PERSON, shared: false };
  }

  // ---- from the Quizzes plugin ---------------------------------------------------------

  // What Quizzes, this plugin's name before 0.3.0, left in the project: the folder the
  // framework declares as its own, and its workspace's results and practice files.
  quizzesLeft(): { folder: string | null; files: string[]; results: string[] } {
    const declared = this.context().framework.folders.find((folder) => folder.ownedBy === QUIZZES_OWNER)?.name ?? null;
    const walk = (rel: string): string[] => {
      const out: string[] = [];
      for (const name of listDir(this.abs(rel))) {
        if (name.startsWith('.')) continue;
        const inner = `${rel}/${name}`;
        if (statSync(this.abs(inner)).isDirectory()) out.push(...walk(inner));
        else out.push(inner);
      }
      return out;
    };
    const files = declared && declared !== this.folderName() ? walk(declared).filter((rel) => rel.endsWith('.md')) : [];
    const results = [...walk(`${QUIZZES_WORKSPACE}/results`), ...walk(`${QUIZZES_WORKSPACE}/local`)];
    return { folder: declared, files, results };
  }

  // Brings everything Quizzes kept into Academy: each quiz and course into Academy's folder,
  // under the same names where they are free, and every result, enrollment, and practice
  // file into Academy's workspace. Ids stay, so every attempt still names its quiz. The old
  // folder's entry in the framework is the framework editor's to take out.
  moveFromQuizzes(): { quizzes: number; courses: number; results: number; folder: string | null } {
    this.changed();
    const left = this.quizzesLeft();
    let quizzes = 0;
    let courses = 0;
    const target = this.folderName();
    mkdirSync(this.abs(target), { recursive: true });
    if (left.folder && left.folder !== target) {
      for (const name of listDir(this.abs(left.folder))) {
        if (name.startsWith('.')) continue;
        const from = `${left.folder}/${name}`;
        const isCourse = statSync(this.abs(from)).isDirectory();
        let to = `${target}/${name}`;
        for (let turn = 2; existsSync(this.abs(to)); turn += 1) to = isCourse ? `${target}/${name}-${turn}` : `${target}/${name.replace(/\.md$/, '')}-${turn}.md`;
        renameSync(this.abs(from), this.abs(to));
        if (isCourse) {
          courses += 1;
          quizzes += listDir(this.abs(to)).filter((inner) => inner.endsWith('.md') && inner !== COURSE_FILE).length;
        } else if (name.endsWith('.md')) quizzes += 1;
      }
    }
    let results = 0;
    for (const part of ['results', 'local']) {
      const from = this.abs(`${QUIZZES_WORKSPACE}/${part}`);
      if (!existsSync(from)) continue;
      const moveInto = (source: string, destination: string): void => {
        mkdirSync(destination, { recursive: true });
        for (const name of listDir(source)) {
          const inner = path.join(source, name);
          const outer = path.join(destination, name);
          if (statSync(inner).isDirectory()) moveInto(inner, outer);
          else if (!existsSync(outer)) {
            renameSync(inner, outer);
            results += 1;
          }
        }
        if (listDir(source).length === 0) rmSync(source, { recursive: true });
      };
      moveInto(from, path.join(this.host.workspace, part));
    }
    // the folders the move emptied go too, so the check does not report a folder nobody declares
    const emptied = (rel: string): void => {
      const folder = this.abs(rel);
      if (existsSync(folder) && listDir(folder).every((name) => name.startsWith('.'))) rmSync(folder, { recursive: true });
    };
    if (left.folder && left.folder !== target) emptied(left.folder);
    emptied(QUIZZES_WORKSPACE);
    return { quizzes, courses, results, folder: left.folder && left.folder !== target ? left.folder : null };
  }

  // ---- enrollments -------------------------------------------------------------------

  // A person's own file beside their attempts, so two people enrolling never conflict
  // (Academy REQ41): the courses they are in, each with when they enrolled.
  enrollmentsOf(alias: string): Readonly<Record<string, string>> {
    return this.once(`enrollments:${alias}`, () => {
      try {
        const held = cachedRead(path.join(this.host.workspace, 'results', alias, ENROLLMENTS_FILE), 'yaml', parseYaml) as { courses?: Record<string, string> } | null;
        return held?.courses ?? {};
      } catch {
        return {};
      }
    });
  }

  // Everyone in a course, read from each person's own file.
  enrolledIn(course: string): Array<{ alias: string; since: string }> {
    const folder = path.join(this.host.workspace, 'results');
    return listDir(folder).flatMap((alias) => {
      const since = this.enrollmentsOf(alias)[course];
      return since ? [{ alias, since }] : [];
    });
  }

  async setEnrolled(alias: string, course: string, enrolled: boolean): Promise<void> {
    const held = { ...this.enrollmentsOf(alias) };
    if (enrolled === Boolean(held[course])) return;
    this.changed();
    if (enrolled) held[course] = new Date().toISOString();
    else delete held[course];
    await this.host.writeFile(`${this.workspaceRel}/results/${alias}/${ENROLLMENTS_FILE}`, stringifyYaml({ courses: held }));
  }

  // ---- study sessions ----------------------------------------------------------------

  sessionsDone(alias: string): Readonly<Record<string, string>> {
    return this.once(`sessions:${alias}`, () => {
      try {
        const held = cachedRead(path.join(this.host.workspace, 'results', alias, 'sessions.yaml'), 'yaml', parseYaml) as { done?: Record<string, string> } | null;
        return held?.done ?? {};
      } catch {
        return {};
      }
    });
  }

  async setSessionDone(alias: string, blueprint: string, done: boolean): Promise<void> {
    const held = { ...this.sessionsDone(alias) };
    this.changed();
    if (done) held[blueprint] = new Date().toISOString().slice(0, 10);
    else delete held[blueprint];
    await this.host.writeFile(`${this.workspaceRel}/results/${alias}/sessions.yaml`, stringifyYaml({ done: held }));
  }

  // The blueprints a course's link names: one by id, or a collection's or a category's.
  // Blueprints by id, with the headings of their sections, for a question's reference (Academy REQ61).
  sectionsOf(ids: string[]): Array<{ id: string; title: string; rel: string; sections: string[] }> {
    const wanted = new Set(ids);
    const found: Array<{ id: string; title: string; rel: string; sections: string[] }> = [];
    for (const blueprint of this.context().blueprints) {
      const id = blueprint.properties?.['id'];
      if (typeof id !== 'string' || !wanted.has(id)) continue;
      const title = blueprint.properties?.['title'];
      found.push({
        id,
        title: typeof title === 'string' ? title : id,
        rel: blueprint.rel,
        sections: blueprint.headings.filter((heading) => heading.level >= 2 && heading.level <= 3).map((heading) => heading.text.trim()),
      });
    }
    return found;
  }

  blueprintsOf(links: string[]): Array<{ id: string; title: string; rel: string }> {
    const found = new Map<string, { id: string; title: string; rel: string }>();
    for (const blueprint of this.context().blueprints) {
      const id = blueprint.properties?.['id'];
      if (typeof id !== 'string') continue;
      const collection = blueprint.collection.name;
      const category = blueprint.group ? `${collection}/${blueprint.group}` : null;
      if (links.some((link) => link === id || link === collection || link === category)) {
        const title = blueprint.properties?.['title'];
        found.set(id, { id, title: typeof title === 'string' ? title : id, rel: blueprint.rel });
      }
    }
    return [...found.values()].sort((a, b) => a.rel.localeCompare(b.rel));
  }
}
