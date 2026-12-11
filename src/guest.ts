// guest.js: a quiz taken from a public link (Academy REQ69 to REQ71), drawn in the sandboxed frame Eidos runs it in, under
// Eidos's bar (Plugin Share Links REQ14). It has no network, storage, or form of its own: it draws from the guest copy, checks
// each answer through Eidos against the key it never sees, and sends the attempt through Eidos. A guest's words, and every
// word of the guest copy, are drawn as text and never as markup.
import type { GuestDraw, GuestHost, GuestResult } from 'eidosmd/guest';
import { dragRow } from './drag.ts';
import { guestTranslator, type GuestStrings } from './guest-strings.ts';
import type { GuestCopy, GuestQuestion, Shown } from './share.ts';

type Answer = number | number[] | string | string[];
interface Checked {
  question: GuestQuestion;
  answer: Answer;
  right: boolean | null;
  shown: Shown | null;
}

type Translate = ReturnType<typeof guestTranslator>;

const TYPE_NAMES: Record<string, keyof GuestStrings> = {
  choice: 'typeChoice',
  truefalse: 'typeTruefalse',
  all: 'typeAll',
  short: 'typeShort',
  order: 'typeOrder',
  match: 'typeMatch',
  written: 'typeWritten',
};

const STYLE = `
:root { --accent: #a8492a; --accent-soft: #f3e2d9; --on-accent: #fff; --canvas: #faf8f4; --raised: #fff; --sunken: #f1ece3; --line: #e4ddd1;
  --line-strong: #cfc4b2; --fg: #15171b; --muted: #4a4f58; --faint: #6a717c; --ok: #2f6b3a; --err: #a3302a; --warn: #9a6a12; }
:root[data-theme="dark"] { --accent: #e08a63; --accent-soft: #3a2620; --on-accent: #101216; --canvas: #101216; --raised: #171a20; --sunken: #0b0d10;
  --line: #262a31; --line-strong: #343a43; --fg: #ece9e3; --muted: #9ba2ac; --faint: #8a919b; --ok: #7bc48a; --err: #e0756b; --warn: #d8a437; }
html, body { background: var(--canvas); }
.qg { box-sizing: border-box; max-width: 640px; margin: 0 auto; padding: 20px 18px 28px; color: var(--fg);
  font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
.qg *, .qg *::before, .qg *::after { box-sizing: border-box; }
.qg h1 { margin: 0 0 8px; font-size: 26px; line-height: 1.2; letter-spacing: -.01em; }
.qg h2 { margin: 0 0 8px; font-size: 20px; line-height: 1.3; letter-spacing: -.01em; white-space: pre-line; }
.qg p { margin: 0 0 12px; }
.qg .eyebrow { color: var(--faint); font-size: 13px; margin: 0 0 4px; }
.qg .muted { color: var(--muted); } .qg .faint { color: var(--faint); font-size: 13px; }
.qg .context { color: var(--muted); white-space: pre-line; }
.qg .chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12.5px; }
.qg .chip { background: var(--sunken); border-radius: 99px; padding: 2px 10px; font-weight: 600; color: var(--muted); }
.qg .pos { margin-left: auto; background: var(--accent-soft); color: var(--accent); border-radius: 99px; padding: 2px 10px; font-weight: 700; }
.qg .track { height: 6px; background: var(--sunken); border-radius: 99px; margin: 10px 0 20px; overflow: hidden; }
.qg .track > div { height: 100%; background: var(--accent); border-radius: 99px; }
.qg img.picture { display: block; max-width: 100%; height: auto; border-radius: 10px; margin: 0 0 14px; }
.qg .option { display: flex; gap: 10px; align-items: center; width: 100%; min-height: 48px; margin: 0 0 8px; padding: 12px 14px; border: 1px solid var(--line-strong);
  border-radius: 12px; background: var(--raised); color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
.qg .option:disabled { cursor: default; }
.qg .option.picked { border-color: var(--accent); background: var(--accent-soft); box-shadow: 0 0 0 1px var(--accent); }
.qg .option input { width: 18px; height: 18px; margin: 0; accent-color: var(--accent); flex: none; }
.qg .option.right { border-color: var(--ok); background: color-mix(in srgb, var(--ok) 12%, var(--raised)); }
.qg .option.wrong { border-color: var(--err); background: color-mix(in srgb, var(--err) 12%, var(--raised)); }
.qg label.field { display: block; font-weight: 600; margin: 16px 0 4px; }
.qg input.text, .qg textarea, .qg select { width: 100%; min-height: 46px; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 10px;
  background: var(--raised); color: var(--fg); font: inherit; }
.qg textarea { min-height: 120px; resize: vertical; }
.qg .row { display: flex; gap: 8px; align-items: center; margin: 0 0 8px; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--raised); }
.qg .row > span { flex: 1; }
.qg .row.sortable { cursor: grab; user-select: none; } .qg .row.held { border-color: var(--accent); box-shadow: 0 8px 24px rgb(0 0 0 / .14); cursor: grabbing; }
.qg .row .grip { flex: none; padding: 4px 2px; color: var(--muted); font-size: 18px; font-weight: 400; line-height: 1; touch-action: none; cursor: grab; }
.qg .pair { margin: 0 0 12px; } .qg .pair > label > span { display: block; font-weight: 600; margin-bottom: 4px; }
.qg .row.right, .qg input.text.right, .qg select.right { border-color: var(--ok); background: color-mix(in srgb, var(--ok) 12%, var(--raised)); }
.qg .row.wrong, .qg input.text.wrong, .qg select.wrong { border-color: var(--err); background: color-mix(in srgb, var(--err) 12%, var(--raised)); }
.qg .option .tag, .qg .row .tag { flex: none; margin-left: auto; font-size: 12.5px; font-weight: 600; }
.qg .tag.ok { color: var(--ok); } .qg .tag.no { color: var(--err); }
.qg .pair .says { display: block; margin-top: 4px; color: var(--ok); font-size: 13px; font-weight: 600; }
.qg button.btn { display: inline-flex; align-items: center; justify-content: center; min-height: 46px; padding: 10px 22px; border: 1px solid var(--accent);
  border-radius: 99px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; cursor: pointer; }
.qg button.btn:disabled { opacity: .45; cursor: default; }
.qg button.btn.block { display: flex; width: 100%; }
.qg button.quiet { border: 0; background: transparent; color: var(--muted); font: inherit; padding: 10px 4px; cursor: pointer; }
.qg button.small { min-height: 36px; min-width: 36px; padding: 4px 10px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--raised); color: var(--fg); font: inherit; cursor: pointer; }
.qg button.small:disabled { opacity: .35; cursor: default; }
.qg .feedback { border-left: 3px solid var(--ok); background: var(--raised); border-radius: 0 10px 10px 0; padding: 10px 12px; margin: 6px 0 16px; white-space: pre-line; }
.qg .feedback.wrong { border-left-color: var(--err); } .qg .feedback.wait { border-left-color: var(--warn); } .qg .feedback.problem { border-left-color: var(--warn); }
.qg .feedback a { color: var(--accent); } .qg .reference { display: block; color: var(--faint); font-size: 13px; margin-top: 6px; }
.qg .score { text-align: center; margin: 4px 0 2px; } .qg .score b { font-size: 64px; color: var(--accent); letter-spacing: -.04em; font-variant-numeric: tabular-nums; }
.qg .score span { font-size: 28px; font-weight: 700; margin-left: 6px; }
.qg .pill { display: inline-block; background: var(--accent-soft); color: var(--accent); border-radius: 99px; padding: 2px 12px; font-size: 13px; font-weight: 600; }
.qg .center { text-align: center; }
.qg ol.review { list-style: none; margin: 18px 0; padding: 0; }
.qg ol.review li { border-top: 1px solid var(--line); padding: 10px 0; }
.qg ol.review .mark { font-weight: 700; margin-right: 6px; } .qg .ok { color: var(--ok); } .qg .no { color: var(--err); } .qg .waits { color: var(--warn); }
.qg .detail { color: var(--muted); font-size: 13.5px; white-space: pre-line; }
.qg .gap { height: 12px; }
.qg :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

// An element with its text, never its markup.
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...children: Array<Node | string | null | false>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'class') node.className = value;
    else node.setAttribute(name, value);
  }
  for (const child of children) if (child !== null && child !== false) node.append(child);
  return node;
}
const button = (label: string, onClick: () => void, className = 'btn'): HTMLButtonElement => {
  const held = el('button', { class: className, type: 'button' }, label);
  held.addEventListener('click', onClick);
  return held;
};

const shuffled = <T>(values: T[]): T[] => {
  const out = [...values];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [out[index], out[other]] = [out[other]!, out[index]!];
  }
  return out;
};

function readCopy(text: string): GuestCopy | null {
  try {
    const held = JSON.parse(text) as GuestCopy;
    return held && held.academy === 1 && Array.isArray(held.questions) ? held : null;
  } catch {
    return null;
  }
}

const percent = (points: number, of: number): number => (of > 0 ? Math.round((points / of) * 100) : 0);

// Why each wrong option the guest picked is wrong, where the quiz says, each named by its option.
function pickedWrongWhys(question: GuestQuestion, shown: Shown | null, answer: Answer): string[] {
  const whys = shown?.option_whys;
  if (!Array.isArray(whys)) return [];
  const picked = Array.isArray(answer) ? answer : [answer];
  return picked.flatMap((index) => {
    if (typeof index !== 'number') return [];
    const why = whys[index];
    return why ? [`${question.options[index] ?? ''}: ${why}`] : [];
  });
}

const isShown = (value: unknown): value is Shown => typeof value === 'object' && value !== null && typeof (value as Shown).right === 'string';

// What Eidos said when it did not take an answer or an attempt, in words a guest can act on.
function problemOf(result: GuestResult, t: Translate): string {
  if (result.code === 'limit') return t('problemLimit');
  if (result.code === 'not-taking-responses') return t('problemNotTaking');
  if (result.code === 'too-large' || result.code === 'refused') return t('problemTooLarge');
  return t('problemUnreached');
}

const draw: GuestDraw<HTMLElement> = (root: HTMLElement, eidos: GuestHost) => {
  document.head.append(el('style', {}, STYLE));
  const t = guestTranslator(eidos.locale);
  const pointsText = (count: number): string => (count === 1 ? t('pointsOne') : t('pointsOther', { count }));
  let copy = readCopy(eidos.guest);
  if (!copy) throw new Error('the guest copy is not an Academy quiz');
  eidos.changed((next) => {
    const read = readCopy(next);
    if (!read) return;
    copy = read;
    // a guest mid-quiz keeps the questions they started with; one who has not begun sees the quiz as it now stands
    if (stage === 'start') start();
  });

  let stage: 'start' | 'question' | 'result' = 'start';
  let name: string | null = null;
  let order: GuestQuestion[] = [];
  let at = 0;
  let checked: Checked[] = [];

  const show = (...children: Array<Node | null | false>): void => {
    root.replaceChildren(el('main', { class: 'qg' }, ...children));
    const focus = root.querySelector<HTMLElement>('[data-focus]');
    focus?.focus();
  };

  function start(): void {
    stage = 'start';
    const quiz = copy!;
    const points = quiz.questions.reduce((total, question) => total + question.points, 0);
    const about = el(
      'p',
      { class: 'muted' },
      t('about', { questions: quiz.questions.length === 1 ? t('questionsOne') : t('questionsOther', { count: quiz.questions.length }), points: pointsText(points) }),
    );
    if (quiz.questions.length === 0) {
      show(el('h1', { tabindex: '-1', 'data-focus': '' }, quiz.title), el('p', { class: 'muted' }, t('noQuestions')));
      return;
    }
    const begin = button(
      t('begin'),
      () => {
        name = input ? input.value.trim() || null : null;
        if (quiz.guest_name === 'required' && !name) return;
        order = quiz.shuffle_questions ? shuffled(quiz.questions) : [...quiz.questions];
        at = 0;
        checked = [];
        ask();
      },
      'btn block',
    );
    let input: HTMLInputElement | null = null;
    const parts: Array<Node | null> = [];
    if (quiz.guest_name !== 'none') {
      input = el('input', { class: 'text', id: 'qg-name', type: 'text', autocomplete: 'name', maxlength: '120', ...(name ? { value: name } : {}) });
      const required = quiz.guest_name === 'required';
      begin.disabled = required && !name;
      input.addEventListener('input', () => (begin.disabled = required && input!.value.trim() === ''));
      input.addEventListener('keydown', (event) => event.key === 'Enter' && !begin.disabled && begin.click());
      parts.push(el('label', { class: 'field', for: 'qg-name' }, required ? t('yourName') : t('yourNameOptional')), input, el('p', { class: 'faint' }, t('nameSeen')), el('div', { class: 'gap' }));
    }
    show(quiz.course ? el('p', { class: 'eyebrow' }, quiz.course) : null, el('h1', { tabindex: '-1', 'data-focus': '' }, quiz.title), about, ...parts, begin);
    if (input) input.focus();
  }

  function ask(): void {
    stage = 'question';
    const question = order[at]!;
    const total = order.length;
    const typeKey = TYPE_NAMES[question.type];
    const head = el(
      'div',
      { class: 'chips' },
      el('span', { class: 'chip' }, typeKey ? t(typeKey) : question.type),
      el('span', { class: 'chip' }, pointsText(question.points)),
      el('span', { class: 'pos', 'aria-label': t('questionOf', { at: at + 1, total }) }, `${at + 1} / ${total}`),
    );
    const bar = el('div', { class: 'track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(at) });
    const fill = el('div');
    fill.style.width = `${Math.round((at / total) * 100)}%`;
    bar.append(fill);
    const prompt = el('h2', { tabindex: '-1', 'data-focus': '' }, question.prompt);
    const picture = question.image ? el('img', { class: 'picture', alt: '', src: `image/${encodeURIComponent(question.image)}` }) : null;
    const context = question.context.trim() ? el('p', { class: 'context' }, question.context) : null;
    const feedback = el('div', { 'aria-live': 'polite' });
    const after = el('div');
    const form = el('div');
    const answering = answerer(question, form, (answer) => void submitAnswer(question, answer, answering, feedback, after));
    show(head, bar, prompt, picture, context, form, feedback, after);
  }

  // The controls for one question, by its type; `send` is called with the answer once the guest gives it.
  function answerer(question: GuestQuestion, form: HTMLElement, send: (answer: Answer) => void): { lock: (shown: Shown | null, right: boolean | null, answer: Answer) => void; unlock: () => void } {
    const controls: Array<HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> = [];
    const lockAll = (): void => controls.forEach((control) => (control.disabled = true));
    const unlockAll = (): void => controls.forEach((control) => (control.disabled = false));
    if (question.type === 'choice' || question.type === 'truefalse') {
      const shown = copy!.shuffle_options && question.type === 'choice' ? shuffled(question.options.map((_, index) => index)) : question.options.map((_, index) => index);
      const buttons = new Map<number, HTMLButtonElement>();
      // a click picks an answer and Check answer gives it, so a guest can think it over before it counts
      let picked: number | null = null;
      const give = button(t('checkAnswer'), () => {
        if (picked === null) return;
        lockAll();
        send(picked);
      });
      const pick = (index: number): void => {
        picked = index;
        for (const [at, option] of buttons) {
          option.classList.toggle('picked', at === index);
          option.setAttribute('aria-pressed', String(at === index));
        }
        give.disabled = false;
      };
      for (const index of shown) {
        const option = button(question.options[index] ?? '', () => pick(index), 'option');
        option.setAttribute('aria-pressed', 'false');
        buttons.set(index, option);
        controls.push(option);
        form.append(option);
      }
      give.disabled = true;
      controls.push(give);
      form.append(el('div', { class: 'gap' }), give);
      return {
        lock: (said, right, answer) => {
          lockAll();
          give.remove();
          for (const option of buttons.values()) option.classList.remove('picked');
          const chosen = buttons.get(answer as number);
          if (right !== null) chosen?.classList.add(right ? 'right' : 'wrong');
          if (right === false && said) for (const [index, option] of buttons) if ((question.options[index] ?? '').trim() === said.right) option.classList.add('right');
        },
        unlock: () => {
          for (const option of buttons.values()) option.disabled = false;
          give.disabled = picked === null;
        },
      };
    }
    const check = button(question.type === 'written' ? t('submit') : t('checkAnswer'), () => {
      const answer = read();
      if (answer === null) return;
      lockAll();
      send(answer);
    });
    let read: () => Answer | null = () => null;
    // put in order draws its arrows from whether it is locked, so it is drawn again on either
    let repaint: (() => void) | null = null;
    // marks each option, item, or pair right or wrong once Eidos has checked the answer, from the key's shape of it
    let mark: ((said: Shown | null, right: boolean | null) => void) | null = null;
    if (question.type === 'all') {
      const shown = copy!.shuffle_options ? shuffled(question.options.map((_, index) => index)) : question.options.map((_, index) => index);
      const boxes = new Map<number, HTMLInputElement>();
      const labels = new Map<number, HTMLLabelElement>();
      for (const index of shown) {
        const box = el('input', { type: 'checkbox' });
        const label = el('label', { class: 'option' }, box, question.options[index] ?? '');
        boxes.set(index, box);
        labels.set(index, label);
        controls.push(box);
        form.append(label);
      }
      mark = (said) => {
        const key = said?.key;
        if (!Array.isArray(key)) return;
        for (const [index, label] of labels) {
          const correct = (key as unknown[]).includes(index);
          const chose = boxes.get(index)?.checked === true;
          if (correct) label.classList.add('right');
          else if (chose) label.classList.add('wrong');
          // a true option left unchecked reads apart from one checked, since both are drawn as right
          if (correct && !chose) label.append(el('span', { class: 'tag ok' }, t('missed')));
          if (!correct && chose) label.append(el('span', { class: 'tag no' }, t('notTrue')));
        }
      };
      read = () =>
        [...boxes]
          .filter(([, box]) => box.checked)
          .map(([index]) => index)
          .sort((a, b) => a - b);
    } else if (question.type === 'short' || question.type === 'written') {
      const id = `qg-${question.id}`;
      const field = question.type === 'short' ? el('input', { class: 'text', id, type: 'text', autocomplete: 'off', maxlength: '2000' }) : el('textarea', { id, maxlength: '10000' });
      controls.push(field);
      form.append(el('label', { class: 'field', for: id }, question.type === 'short' ? t('yourAnswer') : t('yourAnswerWritten')), field, el('div', { class: 'gap' }));
      if (field instanceof HTMLInputElement) field.addEventListener('keydown', (event) => event.key === 'Enter' && !check.disabled && check.click());
      read = () => (field.value.trim() === '' ? null : field.value.trim());
      if (question.type === 'short') mark = (_said, right) => right !== null && field.classList.add(right ? 'right' : 'wrong');
    } else if (question.type === 'order') {
      const items = [...question.items];
      const list = el('ol', { style: 'list-style:none;margin:0;padding:0', 'aria-label': t('orderList') });
      // the item being dragged, drawn lifted
      let held: string | null = null;
      // the items in their right order, once the answer is checked
      let rightOrder: string[] | null = null;
      const paint = (): void => {
        list.replaceChildren(
          ...items.map((item, index) => {
            const up = button('↑', () => move(index, -1), 'small');
            const down = button('↓', () => move(index, 1), 'small');
            up.setAttribute('aria-label', t('moveUp', { item }));
            down.setAttribute('aria-label', t('moveDown', { item }));
            up.disabled = index === 0 || check.disabled;
            down.disabled = index === items.length - 1 || check.disabled;
            if (rightOrder) {
              const belongs = rightOrder.indexOf(item);
              const placed = belongs === index;
              return el(
                'li',
                { class: `row ${placed ? 'right' : 'wrong'}` },
                el('span', {}, `${index + 1} · ${item}`),
                el('span', { class: `tag ${placed ? 'ok' : 'no'}` }, placed ? t('inPlace') : belongs >= 0 ? t('goes', { at: belongs + 1 }) : t('notInPlace')),
              );
            }
            if (check.disabled) return el('li', { class: 'row' }, el('span', {}, `${index + 1} · ${item}`), up, down);
            const row = el(
              'li',
              { class: `row sortable${held === item ? ' held' : ''}` },
              el('b', { class: 'grip', 'data-grip': '', 'aria-hidden': 'true' }, '⠿'),
              el('span', {}, `${index + 1} · ${item}`),
              up,
              down,
            );
            row.addEventListener('pointerdown', (event) => {
              const dragging = dragRow(event, list, index, place, () => {
                held = null;
                paint();
              });
              if (!dragging) return;
              held = item;
              paint();
            });
            return row;
          }),
        );
      };
      const place = (from: number, to: number): void => {
        const [taken] = items.splice(from, 1);
        items.splice(to, 0, taken!);
        paint();
      };
      const move = (index: number, by: number): void => {
        const [taken] = items.splice(index, 1);
        items.splice(index + by, 0, taken!);
        paint();
        list.querySelectorAll<HTMLButtonElement>('button')[index * 2 + by * 2 + (by > 0 ? 1 : 0)]?.focus();
      };
      paint();
      form.append(list, el('p', { class: 'faint' }, t('orderHint')), el('div', { class: 'gap' }));
      read = () => [...items];
      repaint = paint;
      mark = (said) => {
        if (!Array.isArray(said?.key)) return;
        rightOrder = (said.key as unknown[]).map(String);
        paint();
      };
    } else if (question.type === 'match') {
      const selects: HTMLSelectElement[] = [];
      question.lefts.forEach((left, index) => {
        const id = `qg-${question.id}-${index}`;
        const select = el('select', { id }, el('option', { value: '' }, t('choose')), ...question.rights.map((right) => el('option', { value: right }, right)));
        selects.push(select);
        controls.push(select);
        form.append(el('div', { class: 'pair' }, el('label', { for: id }, el('span', {}, left)), select));
      });
      mark = (said) => {
        const key = said?.key;
        if (!Array.isArray(key)) return;
        selects.forEach((select, index) => {
          const wanted = String(key[index] ?? '');
          const placed = select.value === wanted;
          select.classList.add(placed ? 'right' : 'wrong');
          if (!placed) select.after(el('span', { class: 'says' }, t('answerIs', { answer: wanted })));
        });
      };
      read = () => (selects.some((select) => select.value === '') ? null : selects.map((select) => select.value));
    }
    controls.push(check);
    form.append(check);
    return {
      lock: (said, right) => {
        lockAll();
        check.remove();
        mark?.(said, right);
        repaint?.();
      },
      unlock: () => {
        unlockAll();
        repaint?.();
      },
    };
  }

  async function submitAnswer(
    question: GuestQuestion,
    answer: Answer,
    answering: { lock: (shown: Shown | null, right: boolean | null, answer: Answer) => void; unlock: () => void },
    feedback: HTMLElement,
    after: HTMLElement,
  ): Promise<void> {
    feedback.replaceChildren(el('p', { class: 'faint' }, t('checking')));
    const result = await eidos.check(question.id, answer);
    if (!result.ok) {
      answering.unlock();
      feedback.replaceChildren(el('div', { class: 'feedback problem', role: 'alert' }, problemOf(result, t)));
      return;
    }
    const shown = isShown(result.shown) ? result.shown : null;
    const right = result.right === true ? true : result.right === false ? false : null;
    answering.lock(shown, right, answer);
    checked.push({ question, answer, right, shown });
    feedback.replaceChildren(feedbackOf(question, right, shown, answer));
    const last = at === order.length - 1;
    const next = button(last ? t('seeResult') : t('nextQuestion'), () => {
      if (last) void finish();
      else {
        at += 1;
        ask();
      }
    });
    after.replaceChildren(next);
    next.focus();
  }

  function feedbackOf(question: GuestQuestion, right: boolean | null, shown: Shown | null, answer: Answer): HTMLElement {
    const box = el('div', { class: `feedback ${right === true ? '' : right === false ? 'wrong' : 'wait'}` });
    if (question.type === 'written') {
      box.append(el('b', {}, t('sentToGrade')));
      if (shown?.model) box.append(el('span', {}, t('modelAnswer', { answer: shown.model })));
      if (shown?.covers) box.append(el('span', { class: 'reference' }, t('fullAnswerCovers', { covers: shown.covers })));
    } else {
      box.append(el('b', {}, right ? t('correct') : t('notQuite')));
      if (!right && shown?.right) box.append(el('span', {}, t('theAnswer', { answer: shown.right })));
      for (const why of pickedWrongWhys(question, shown, answer)) box.append(el('span', {}, why));
      if (shown?.why) box.append(el('span', {}, shown.why));
    }
    const reference = shown?.reference;
    if (reference && 'text' in reference) box.append(el('span', { class: 'reference' }, reference.text));
    if (reference && 'url' in reference && /^https?:\/\//i.test(reference.url))
      box.append(el('a', { class: 'reference', href: reference.url, target: '_blank', rel: 'noopener noreferrer' }, `${reference.url} ↗`));
    return box;
  }

  async function finish(): Promise<void> {
    stage = 'result';
    const sending = el('p', { class: 'muted', role: 'status' }, t('sending'));
    show(el('h1', { tabindex: '-1', 'data-focus': '' }, copy!.title), sending);
    const answers: Record<string, Answer> = {};
    for (const held of checked) answers[held.question.id] = held.answer;
    const result = await eidos.submit({ quiz: copy!.quiz, name, answers });
    if (!result.ok) {
      show(
        el('h1', { tabindex: '-1', 'data-focus': '' }, t('notSent')),
        el('div', { class: 'feedback problem', role: 'alert' }, t('stillHere', { problem: problemOf(result, t) })),
        button(t('sendAgain'), () => void finish()),
      );
      return;
    }
    const score = result.score;
    const points = score?.points ?? checked.reduce((total, held) => total + (held.right ? held.question.points : 0), 0);
    const of = order.reduce((total, question) => total + question.points, 0);
    const waiting = checked.filter((held) => held.right === null).length;
    show(
      waiting > 0 ? el('p', { class: 'center' }, el('span', { class: 'pill' }, waiting === 1 ? t('waitingOne') : t('waitingOther', { count: waiting }))) : null,
      el('p', { class: 'score', tabindex: '-1', 'data-focus': '', 'aria-label': t('scoreLabel', { points, of }) }, el('b', {}, String(points)), el('span', {}, t('scoreOf', { of }))),
      el(
        'p',
        { class: 'center' },
        waiting > 0 ? (name ? t('soFarNamed', { name }) : t('soFar')) : name ? t('percentNamed', { percent: percent(points, of), name }) : t('percent', { percent: percent(points, of) }),
      ),
      waiting > 0 ? el('p', { class: 'center faint' }, t('teamGrades')) : null,
      el(
        'ol',
        { class: 'review' },
        ...checked.map((held) => {
          const mark =
            held.right === true
              ? el('span', { class: 'mark ok', 'aria-label': t('right') }, '✓')
              : held.right === false
                ? el('span', { class: 'mark no', 'aria-label': t('wrong') }, '✗')
                : el('span', { class: 'mark waits', 'aria-label': t('waitingGrade') }, '…');
          const earned = held.right === null ? t('earnedWaiting', { of: held.question.points }) : t('earned', { points: held.right ? held.question.points : 0, of: held.question.points });
          const answerLine = held.right === false && held.shown?.right ? t('answerEarned', { answer: held.shown.right, earned }) : earned;
          const whys = pickedWrongWhys(held.question, held.shown, held.answer).map((why) => el('div', { class: 'detail' }, why));
          return el('li', {}, mark, el('b', {}, held.question.prompt), el('div', { class: 'detail' }, answerLine), ...whys);
        }),
      ),
      button(t('takeAgain'), () => start(), 'quiet'),
    );
  }

  start();
};

export default draw;
