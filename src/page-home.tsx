// Academy's home: what to pick up next, what waits for the person, and a table each of the
// project's courses, quizzes, and decks, under the filter bar every list of the page has.
import { useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';
import {
  Empty,
  FilterBar,
  ListFilterBar,
  Pager,
  SortTh,
  Table,
  TableEmpty,
  TableSearch,
  TableWrap,
  Td,
  Text,
  Th,
  Tr,
  matchesSearch,
  useListColumns,
  useListFilters,
  useListSort,
  usePluginHost,
  useSort,
  type ListProperty,
  type PluginHost,
  type SortState,
} from 'eidosmd/page';
import { asPercent, formatDate, LaptopMark, Link, Meter, pageHref, Q, studyHref, useAct, Who } from './page-kit.tsx';
import type { DeckRow_, Overview, Row_ } from './page.tsx';

type T = PluginHost['t'];
type CourseEntry = Overview['courses'][number];
export type HomeTab = 'courses' | 'quizzes' | 'decks';

// A course with what the person has done in it.
interface CourseRow extends CourseEntry {
  quizzes: number;
  decks: number;
  taken: number;
  average: number | null;
  // whether the person follows it: enrolled, or kept just for them
  follows: boolean;
}

// ---- a table under the filter bar ------------------------------------------------------------

interface ListColumn<Item> {
  key: string;
  label: string;
  isShown?: boolean;
  isNumber?: boolean;
  // what the column sorts by; null sorts last either way
  value: (item: Item) => string | number | null;
  cell: (item: Item) => ReactNode;
}

interface ListSpec<Item> {
  // the list's address, which its recent filters and columns are kept under
  list: string;
  search: string;
  titleLabel: string;
  columns: Array<ListColumn<Item>>;
  properties: Array<ListProperty<Item>>;
  searched: (item: Item) => unknown[];
}

interface ListView<Item> {
  bar: JSX.Element;
  kept: Item[];
  shown: readonly string[];
  sort: SortState | null;
  onSort: (key: string) => void;
}

// The filter bar with its columns came with Eidos 0.37; before it a list has the kit's search alone.
const KIT_LISTS = typeof useListFilters === 'function' && typeof useListColumns === 'function' && typeof useListSort === 'function';

function useFullList<Item>(spec: ListSpec<Item>, items: Item[]): ListView<Item> {
  const { columns, titleLabel } = spec;
  const [sort, onSort, setSort] = useListSort();
  const layout = useListColumns(
    spec.list,
    columns.map((column) => ({ key: column.key, label: column.label, isShown: column.isShown !== false })),
  );
  const { bar, kept } = useListFilters(items, spec.properties, spec.searched);
  const sorts = [{ key: 'title', label: titleLabel }, ...columns.map(({ key, label }) => ({ key, label }))];
  return {
    bar: <ListFilterBar list={spec.list} placeholder={spec.search} {...bar} sort={{ held: sort, by: sorts, onChange: setSort }} columns={layout.bar} />,
    kept,
    shown: layout.shown,
    sort,
    onSort,
  };
}

function usePlainList<Item>(spec: ListSpec<Item>, items: Item[]): ListView<Item> {
  const [search, setSearch] = useState('');
  const [sort, onSort] = useSort();
  return {
    bar: <FilterBar search={<TableSearch value={search} placeholder={spec.search} onChange={setSearch} />} />,
    kept: items.filter((item) => matchesSearch(search, spec.searched(item))),
    shown: spec.columns.filter((column) => column.isShown !== false).map((column) => column.key),
    sort,
    onSort,
  };
}

const useList = KIT_LISTS ? useFullList : usePlainList;

function inOrder<Item extends { title: string }>(items: Item[], sort: SortState | null, columns: Array<ListColumn<Item>>): Item[] {
  if (!sort) return items;
  const column = columns.find((held) => held.key === sort.key);
  if (!column && sort.key !== 'title') return items;
  const valueOf = (item: Item): string | number | null => (column ? column.value(item) : item.title);
  return [...items].sort((a, b) => {
    const left = valueOf(a);
    const right = valueOf(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null);
    const order = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
    return order * sort.dir;
  });
}

const PAGE_SIZE = 50;

function ListTable<Item extends { id: string; title: string; local: boolean }>(props: {
  spec: ListSpec<Item>;
  items: Item[];
  hrefOf: (item: Item) => string;
  // a chip after the title, beside Local
  mark?: (item: Item) => ReactNode;
  action: (item: Item) => ReactNode;
}): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const { spec, items, hrefOf } = props;
  const view = useList(spec, items);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const rows = inOrder(view.kept, view.sort, spec.columns);
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const at = Math.min(page, last);
  const columns = view.shown.flatMap((key) => spec.columns.filter((column) => column.key === key));
  return (
    <>
      <div className="qz-listbar">{view.bar}</div>
      {/* the page scrolls, never a table squeezed under what is above it */}
      <TableWrap style={{ flex: 'none' }}>
        <Table rowsOpen>
          <thead>
            <Tr>
              <SortTh sort={view.sort} column="title" onSort={view.onSort}>
                {spec.titleLabel}
              </SortTh>
              {columns.map((column) => (
                <SortTh key={column.key} sort={view.sort} column={column.key} onSort={view.onSort} style={column.isNumber ? { textAlign: 'right' } : undefined}>
                  {column.label}
                </SortTh>
              ))}
              <Th aria-label={t('actions')} style={{ width: 1 }} />
            </Tr>
          </thead>
          <tbody>
            {rows.length === 0 && <TableEmpty colSpan={columns.length + 2}>{t('listNoMatch')}</TableEmpty>}
            {rows.slice(at * pageSize, (at + 1) * pageSize).map((item) => (
              <Tr
                key={item.id}
                onClick={(event: { target: EventTarget }) => {
                  if (!(event.target as HTMLElement).closest('a, button')) host.navigate(hrefOf(item));
                }}
              >
                <Td cell="title">
                  <span className="qz-who">
                    <Link className="qz-cell-title" to={hrefOf(item)}>
                      {item.title}
                    </Link>
                    {item.local && (
                      <span className="qz-badge">
                        <LaptopMark /> {t('local')}
                      </span>
                    )}
                    {props.mark?.(item)}
                  </span>
                </Td>
                {columns.map((column) => (
                  <Td key={column.key} style={column.isNumber ? { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } : undefined}>
                    {column.cell(item)}
                  </Td>
                ))}
                <Td style={{ textAlign: 'right' }}>{props.action(item)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </TableWrap>
      {rows.length > PAGE_SIZE && <Pager total={rows.length} all={items.length} page={at} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize} />}
    </>
  );
}

const Nothing = (): JSX.Element => <Text tone="faint">-</Text>;

// ---- what the three tables share ---------------------------------------------------------------

interface Made {
  created_by: string | null;
  created_by_name: string | null;
}

const choices = <Item,>(items: Item[], read: (item: Item) => { value: string; label: string } | null): Array<{ value: string; label: string }> => {
  const held = new Map<string, string>();
  for (const item of items) {
    const choice = read(item);
    if (choice) held.set(choice.value, choice.label);
  }
  return [...held].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
};

const creatorColumn = <Item extends Made>(t: T): ListColumn<Item> => ({
  key: 'created_by',
  label: t('createdBy'),
  value: (item) => item.created_by_name ?? item.created_by,
  cell: (item) => (item.created_by ? <Who alias={item.created_by} name={item.created_by_name} /> : <Text tone="faint">{t('unknown')}</Text>),
});

const creatorProperty = <Item extends Made>(t: T, items: Item[]): ListProperty<Item> => ({
  key: 'created_by',
  label: t('createdBy'),
  type: 'person',
  read: (item) => item.created_by,
  values: choices(items, (item) => (item.created_by ? { value: item.created_by, label: item.created_by_name ?? item.created_by } : null)),
});

interface Placed {
  course: string | null;
  course_title: string | null;
  place: number | null;
}

const courseColumn = <Item extends Placed>(t: T, host: PluginHost): ListColumn<Item> => ({
  key: 'course',
  label: t('course'),
  // the place is padded so a course's tenth item sorts after its second
  value: (item) => (item.course_title === null ? null : `${item.course_title} ${String(item.place ?? 0).padStart(4, '0')}`),
  cell: (item) =>
    item.course ? (
      <Link className="qz-cell-title qz-muted" style={{ fontWeight: 400 }} to={pageHref(host, `course/${Q(item.course)}`)}>
        {item.course_title}
      </Link>
    ) : (
      <Nothing />
    ),
});

const courseProperty = <Item extends Placed>(t: T, items: Item[]): ListProperty<Item> => ({
  key: 'course',
  label: t('course'),
  type: 'choice',
  read: (item) => item.course,
  values: choices(items, (item) => (item.course ? { value: item.course, label: item.course_title ?? item.course } : null)),
});

const drawsFromColumn = <Item extends { draws_from: string[] }>(t: T): ListColumn<Item> => ({
  key: 'draws_from',
  label: t('drawsFrom'),
  isShown: false,
  value: (item) => item.draws_from.join(', ') || null,
  cell: (item) => item.draws_from.join(', ') || <Nothing />,
});

const statusProperty = <Item extends { status: 'open' | 'closed' }>(t: T): ListProperty<Item> => ({
  key: 'status',
  label: t('status'),
  type: 'choice',
  read: (item) => item.status,
  values: [
    { value: 'open', label: t('statusOpen') },
    { value: 'closed', label: t('closed') },
  ],
});

// ---- courses -------------------------------------------------------------------------------------

function courseRows(overview: Overview): CourseRow[] {
  return overview.courses.map((course) => {
    const quizzes = overview.quizzes.filter((row) => row.course === course.id);
    const scores = quizzes.flatMap((row) => (row.best === null ? [] : [row.best]));
    return {
      ...course,
      quizzes: quizzes.length,
      decks: overview.decks.filter((row) => row.course === course.id).length,
      taken: scores.length,
      average: scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      follows: course.enrolled || course.local,
    };
  });
}

function CoursesTable({ overview, reload }: { overview: Overview; reload: () => void }): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const act = useAct();
  const rows = useMemo(() => courseRows(overview), [overview]);
  const hrefOf = (row: CourseRow): string => pageHref(host, `course/${Q(row.id)}`);
  const spec: ListSpec<CourseRow> = {
    list: '/p/academy/courses',
    search: t('searchCourses'),
    titleLabel: t('course'),
    searched: (row) => [row.id, row.title, row.created_by, row.created_by_name],
    columns: [
      { key: 'quizzes', label: t('quizzes'), isNumber: true, value: (row) => row.quizzes, cell: (row) => row.quizzes || <Nothing /> },
      ...(overview.features.decks ? [{ key: 'decks', label: t('decks'), isNumber: true, value: (row: CourseRow) => row.decks, cell: (row: CourseRow) => row.decks || <Nothing /> }] : []),
      {
        key: 'progress',
        label: t('myProgress'),
        value: (row) => (row.follows ? row.taken / Math.max(1, row.quizzes) : null),
        cell: (row) => (row.follows ? <Meter done={row.taken} of={row.quizzes} label={t('doneOf', { n: row.taken, of: row.quizzes })} /> : <Text tone="faint">{t('notEnrolledYet')}</Text>),
      },
      { key: 'average', label: t('myAverage'), isNumber: true, value: (row) => row.average, cell: (row) => (row.average === null ? <Nothing /> : asPercent(row.average)) },
      creatorColumn(t),
    ],
    properties: [
      creatorProperty(t, rows),
      { key: 'enrolled', label: t('enrolled'), type: 'boolean', read: (row) => row.follows },
      { key: 'quizzes', label: t('quizzes'), type: 'number', read: (row) => row.quizzes },
      { key: 'title', label: t('title'), type: 'text', read: (row) => row.title },
    ],
  };
  const enroll = (row: CourseRow): Promise<boolean> =>
    act(t('enrollFailed'), async () => {
      await host.post(`course/enroll?id=${Q(row.id)}`);
      reload();
    });
  const action = (row: CourseRow): ReactNode => {
    if (!row.follows)
      return (
        <button type="button" className="qz-btn secondary" disabled={!overview.may_sign} onClick={() => void enroll(row)}>
          {t('enroll')}
        </button>
      );
    return (
      <Link className="qz-btn secondary" to={hrefOf(row)}>
        {row.taken > 0 && row.taken < row.quizzes ? t('continue') : t('open')}
      </Link>
    );
  };
  return <ListTable spec={spec} items={rows} hrefOf={hrefOf} action={action} />;
}

// ---- quizzes -------------------------------------------------------------------------------------

const takeHref = (host: PluginHost, row: Row_, kind: 'official' | 'practice', mode: 'whole' | 'missed' = 'whole'): string => `${pageHref(host, `take/${Q(row.id)}`)}?kind=${kind}&mode=${mode}`;

// How the person may take a quiz now: officially, as practice alone, or not at all.
function wayIn(row: Row_, overview: Overview): 'official' | 'practice' | null {
  if (row.questions === 0) return null;
  if (row.local) return 'practice';
  if (row.status === 'open') return overview.may_sign ? 'official' : 'practice';
  return row.may_edit ? 'practice' : null;
}

function QuizzesTable({ overview }: { overview: Overview }): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const rows = overview.quizzes;
  const spec: ListSpec<Row_> = {
    list: '/p/academy/quizzes',
    search: t('searchQuizzes'),
    titleLabel: t('quiz'),
    searched: (row) => [row.id, row.title, row.course_title, row.created_by, row.created_by_name, ...row.draws_from],
    columns: [
      ...(overview.features.courses ? [courseColumn<Row_>(t, host)] : []),
      { key: 'questions', label: t('questions'), isNumber: true, value: (row) => row.questions, cell: (row) => row.questions },
      {
        key: 'best',
        label: t('myBest'),
        isNumber: true,
        value: (row) => row.best,
        cell: (row) => {
          if (row.best !== null) return asPercent(row.best);
          return row.waiting ? <Text tone="muted">{t('waitingForGrade')}</Text> : <Nothing />;
        },
      },
      { key: 'last_taken', label: t('lastTaken'), value: (row) => row.last_taken, cell: (row) => (row.last_taken ? formatDate(row.last_taken) : <Nothing />) },
      {
        key: 'status',
        label: t('status'),
        value: (row) => row.status,
        cell: (row) => <span className={`qz-badge${row.status === 'open' ? ' good' : ''}`}>{row.status === 'open' ? t('statusOpen') : t('closed')}</span>,
      },
      creatorColumn(t),
      drawsFromColumn(t),
    ],
    properties: [
      ...(overview.features.courses ? [courseProperty(t, rows)] : []),
      statusProperty(t),
      creatorProperty(t, rows),
      { key: 'best', label: t('myBest'), type: 'number', read: (row) => (row.best === null ? null : Math.round(row.best * 100)) },
      { key: 'last_taken', label: t('lastTaken'), type: 'date', past: true, read: (row) => row.last_taken },
      { key: 'questions', label: t('questions'), type: 'number', read: (row) => row.questions },
      { key: 'title', label: t('title'), type: 'text', read: (row) => row.title },
    ],
  };
  const action = (row: Row_): ReactNode => {
    const way = wayIn(row, overview);
    if (way === null) return null;
    let label = row.last_taken === null ? t('take') : t('retake');
    if (way === 'practice' && !row.local) label = t('practice');
    return (
      <Link className="qz-btn secondary" to={takeHref(host, row, way)}>
        {label}
      </Link>
    );
  };
  return <ListTable spec={spec} items={rows} hrefOf={(row) => pageHref(host, `quiz/${Q(row.id)}`)} action={action} />;
}

// ---- decks ---------------------------------------------------------------------------------------

const mayStudy = (row: DeckRow_): boolean => row.cards > 0 && (row.status === 'open' || row.may_edit);

function DecksTable({ overview }: { overview: Overview }): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const rows = overview.decks;
  const spec: ListSpec<DeckRow_> = {
    list: '/p/academy/decks',
    search: t('searchDecks'),
    titleLabel: t('deck'),
    searched: (row) => [row.id, row.title, row.course_title, row.created_by, row.created_by_name, ...row.draws_from],
    columns: [
      ...(overview.features.courses ? [courseColumn<DeckRow_>(t, host)] : []),
      { key: 'cards', label: t('cards'), isNumber: true, value: (row) => row.cards, cell: (row) => row.cards },
      {
        key: 'learned',
        label: t('learned'),
        value: (row) => (row.cards === 0 ? null : row.learned / row.cards),
        cell: (row) => <Meter done={row.learned} of={row.cards} label={t('xOfY', { n: row.learned, of: row.cards })} />,
      },
      { key: 'last_studied', label: t('lastStudied'), value: (row) => row.last_studied, cell: (row) => (row.last_studied ? formatDate(row.last_studied) : <Nothing />) },
      creatorColumn(t),
      drawsFromColumn(t),
    ],
    properties: [
      ...(overview.features.courses ? [courseProperty(t, rows)] : []),
      statusProperty(t),
      creatorProperty(t, rows),
      { key: 'cards', label: t('cards'), type: 'number', read: (row) => row.cards },
      { key: 'last_studied', label: t('lastStudied'), type: 'date', past: true, read: (row) => row.last_studied },
      { key: 'title', label: t('title'), type: 'text', read: (row) => row.title },
    ],
  };
  return (
    <ListTable
      spec={spec}
      items={rows}

      hrefOf={(row) => pageHref(host, `deck/${Q(row.id)}`)}
      mark={(row) => row.status === 'closed' && <span className="qz-badge">{t('closed')}</span>}
      action={(row) =>
        mayStudy(row) && (
          <Link className="qz-btn secondary" to={studyHref(host, { deck: row.id })}>
            {t('study')}
          </Link>
        )
      }
    />
  );
}

// ---- the cards ------------------------------------------------------------------------------------

const isUntaken = (row: Row_): boolean => row.best === null && !row.waiting && row.questions > 0 && row.status === 'open';

// The quiz to take next: the first one not taken in a course the person follows, a course already begun
// before one that is not; then any other open quiz they have not taken.
export function nextQuiz(overview: Overview): { quiz: Row_; course: CourseRow | null } | null {
  const followed = courseRows(overview).filter((course) => course.follows);
  const begun = [...followed.filter((course) => course.taken > 0), ...followed.filter((course) => course.taken === 0)];
  for (const course of begun) {
    const inCourse = overview.quizzes.filter((row) => row.course === course.id).sort((a, b) => (a.place ?? 0) - (b.place ?? 0));
    const quiz = inCourse.find(isUntaken);
    if (quiz) return { quiz, course };
  }
  const quiz = overview.quizzes.find(isUntaken);
  return quiz ? { quiz, course: null } : null;
}

function UpNext({ overview }: { overview: Overview }): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const next = nextQuiz(overview);
  if (!next)
    return (
      <section className="qz-card qz-home-card">
        <header>
          <h2>{t('upNext')}</h2>
        </header>
        <Text tone="muted">{t('upNextNone')}</Text>
      </section>
    );
  const { quiz, course } = next;
  const way = wayIn(quiz, overview);
  const questions = t(quiz.questions === 1 ? 'questionCountOne' : 'questionCount', { n: quiz.questions });
  const by = quiz.created_by_name ?? quiz.created_by;
  return (
    <section className="qz-card qz-home-card">
      <header>
        <h2>{t('upNext')}</h2>
        {quiz.course_title && <span className="qz-muted qz-small">{quiz.course_title}</span>}
      </header>
      <Link className="qz-home-title" to={pageHref(host, `quiz/${Q(quiz.id)}`)}>
        {quiz.title}
      </Link>
      <span className="qz-muted qz-small">{by && !quiz.local ? t('sizeBy', { size: questions, by }) : questions}</span>
      {course && (
        <div style={{ marginTop: 20 }}>
          <Meter done={course.taken} of={course.quizzes} label={t('doneOf', { n: course.taken, of: course.quizzes })} />
        </div>
      )}
      <div className="qz-home-foot">
        {way && (way === 'official' || quiz.local) && (
          <Link className="qz-btn" to={takeHref(host, quiz, way)}>
            {t('takeQuiz')}
          </Link>
        )}
        {!quiz.local && (
          <Link className="qz-btn secondary" to={takeHref(host, quiz, 'practice')}>
            {t('practice')}
          </Link>
        )}
      </div>
    </section>
  );
}

interface Todo {
  key: string;
  title: string;
  from: string;
  label: string;
  to: string;
}

// What waits for the person: the quiz with the most questions they missed, the cards still to learn, and the
// quiz with the most answers to grade.
export function todosOf(host: PluginHost, overview: Overview): Todo[] {
  const { t } = host;
  const most = (read: (row: Row_) => number, rows: Row_[]): Row_ | null => rows.filter((row) => read(row) > 0).sort((a, b) => read(b) - read(a))[0] ?? null;
  const found: Todo[] = [];
  const missed = most(
    (row) => row.missed,
    overview.quizzes.filter((row) => wayIn(row, overview) !== null),
  );
  if (missed)
    found.push({
      key: 'missed',
      title: t(missed.missed === 1 ? 'missedOne' : 'missedMany', { n: missed.missed }),
      from: missed.title,
      label: t('retry'),
      to: takeHref(host, missed, 'practice', 'missed'),
    });
  const decks = overview.decks.filter((row) => mayStudy(row) && row.learned < row.cards);
  const left = decks.reduce((sum, row) => sum + row.cards - row.learned, 0);
  if (left > 0)
    found.push({
      key: 'cards',
      title: t(left === 1 ? 'cardsToLearnOne' : 'cardsToLearn', { n: left }),
      from: decks.map((row) => row.title).join(', '),
      label: t('study'),
      to: decks.length === 1 ? studyHref(host, { deck: decks[0]!.id }) : pageHref(host, 'study'),
    });
  const toGrade = most((row) => row.to_grade, overview.quizzes);
  if (toGrade)
    found.push({
      key: 'grade',
      title: t(toGrade.to_grade === 1 ? 'answersToGradeOne' : 'answersToGrade', { n: toGrade.to_grade }),
      from: toGrade.title,
      label: t('gradeAction'),
      to: pageHref(host, `quiz/${Q(toGrade.id)}/grade`),
    });
  return found;
}

function Todos({ overview }: { overview: Overview }): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const todos = todosOf(host, overview);
  return (
    <section className="qz-card qz-home-card">
      <header>
        <h2>{t('toDo')}</h2>
      </header>
      {todos.length === 0 && <Text tone="muted">{t('toDoNone')}</Text>}
      {todos.map((todo) => (
        <div className="qz-todo" key={todo.key}>
          <span>
            <span className="qz-block" style={{ fontWeight: 500 }}>
              {todo.title}
            </span>
            <span className="qz-one qz-muted qz-small">{todo.from}</span>
          </span>
          <Link className="qz-btn secondary" to={todo.to}>
            {todo.label}
          </Link>
        </div>
      ))}
    </section>
  );
}

// ---- the page ------------------------------------------------------------------------------------

// The tab asked for while it has something; else the quizzes, then the courses, then the decks.
const tabAt = (asked: string | null, has: HomeTab[]): HomeTab | null => has.find((tab) => tab === asked) ?? (['quizzes', 'courses', 'decks'] as const).find((tab) => has.includes(tab)) ?? null;

export function HomeBody({ overview, asked, reload }: { overview: Overview; asked: string | null; reload: () => void }): JSX.Element {
  const host = usePluginHost();
  const { t } = host;
  const counts: Record<HomeTab, number> = { courses: overview.courses.length, quizzes: overview.quizzes.length, decks: overview.decks.length };
  const has = (['courses', 'quizzes', 'decks'] as const).filter((tab) => counts[tab] > 0);
  const tab = tabAt(asked, has);
  // an address naming a tab with nothing in it, or a part turned off, settles on the one shown
  useEffect(() => {
    if (asked !== null && tab !== null && asked !== tab) host.navigate(`${pageHref(host, '')}?tab=${tab}`, { replace: true });
  }, [asked, host, tab]);
  return (
    <>
      <div className="qz-home-cards">
        {counts.quizzes > 0 && <UpNext overview={overview} />}
        {(counts.quizzes > 0 || counts.decks > 0) && <Todos overview={overview} />}
      </div>
      {has.length > 1 && (
        <div className="qz-tabs qz-home-tabs" role="tablist" aria-label={t('academy')}>
          {has.map((name) => (
            <button key={name} type="button" role="tab" className="qz-tab" aria-selected={name === tab} onClick={() => host.navigate(`${pageHref(host, '')}?tab=${name}`)}>
              {t(name)}
              <span>{counts[name]}</span>
            </button>
          ))}
        </div>
      )}
      {tab === null && <Empty>{t('listEmpty')}</Empty>}
      {tab === 'courses' && <CoursesTable key="courses" overview={overview} reload={reload} />}
      {tab === 'quizzes' && <QuizzesTable key="quizzes" overview={overview} />}
      {tab === 'decks' && <DecksTable key="decks" overview={overview} />}
    </>
  );
}
