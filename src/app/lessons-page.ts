import type { Result, Session, Word } from '../engine/session';
import type { MessageKey } from '../i18n';
import { loadCourse } from './course';
import { someTexts } from './data';
import {
  type Course,
  type Lesson,
  type LessonGroup,
  type LessonProgress,
  type LessonResult,
  PASS_ACCURACY,
  PROGRESS,
  currentLesson,
  exercise,
  fingerOf,
  showLetter,
} from './lessons';
import { $, Runner } from './runner';
import type { Settings } from './settings';
import type { Store } from './store';

export class LessonsPage extends Runner {
  private course: Course | undefined;
  private passed: Record<string, LessonResult> = {};
  private lesson: Lesson | undefined;
  private words: Word[] = [];
  private generation = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    super(root, store, locale);
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      switch (el?.dataset['act']) {
        case 'continue':
          this.open(this.course?.lessons[currentLesson(this.course, this.passed)]);
          break;
        case 'open':
          this.open(this.course?.lessons.find((l) => l.id === el?.dataset['id']));
          break;
        case 'list':
          this.open(undefined);
          break;
        case 'again':
          this.again();
          break;
        case 'new':
          void this.next();
          break;
      }
    });
    addEventListener('hashchange', () => void this.route());
    store.onSettings((s) => this.onSettings(s));
  }

  private onSettings(s: Settings): void {
    const prev = this.settings;
    this.settings = s;
    const reload = (['lang', 'layout', 'input'] as const).some((k) => prev[k] !== s[k]);
    if (reload) {
      // Another layout is another course: its lessons have other ids.
      if (location.hash) history.replaceState(null, '', location.pathname);
      void this.load();
    } else if (this.lesson) this.again();
  }

  async load(): Promise<void> {
    const gen = ++this.generation;
    try {
      const [{ practice, layout, course }, progress] = await Promise.all([
        loadCourse(this.settings),
        this.store.get<LessonProgress>(PROGRESS).catch(() => undefined),
      ]);
      if (gen !== this.generation) return;
      this.practice = practice;
      this.course = course;
      this.profile = this.course.profile;
      this.passed = progress?.[this.progressKey()] ?? {};
      this.setLayout(layout);
      await this.route();
    } catch {
      if (gen !== this.generation) return;
      this.course = undefined;
      $(this.root, '#course-list').replaceChildren();
      this.note(this.t('test.loadError'));
    }
    this.root.dataset['ready'] = '1';
  }

  private progressKey(): string {
    return `${this.practice.lang}/${this.practice.layout}`;
  }

  private note(text: string): void {
    const el = $(this.root, '#course-note');
    el.textContent = text;
    el.hidden = !text;
  }

  private open(lesson: Lesson | undefined): void {
    if (lesson) location.hash = lesson.id;
    else {
      history.pushState(null, '', location.pathname);
      void this.route();
    }
  }

  private async route(): Promise<void> {
    const id = decodeURIComponent(location.hash.slice(1));
    this.lesson = this.course?.lessons.find((l) => l.id === id);
    $(this.root, '#course').hidden = !!this.lesson;
    $(this.root, '#lesson').hidden = !this.lesson;
    if (this.lesson) {
      this.renderTheory(this.lesson);
      await this.newText();
      scrollTo(0, 0);
    } else {
      document.body.classList.remove('typing');
      this.typer?.pause();
      this.session = undefined;
      this.renderList();
    }
  }

  private name(l: Lesson): string {
    if (l.kind === 'keys') return l.fresh.map(showLetter).join(' ');
    if (l.kind === 'digits') return l.fresh.join('');
    return this.t(`lesson.${l.kind}` as MessageKey);
  }

  private renderList(): void {
    const course = this.course;
    if (!course) return;
    const { lessons } = course;
    const current = currentLesson(course, this.passed);
    const done = lessons.filter((l) => this.passed[l.id]).length;
    const list = $(this.root, '#course-list');
    list.lang = course.profile.lang;
    const nodes: HTMLElement[] = [];
    let group: LessonGroup | undefined;
    let cards: HTMLElement | undefined;
    lessons.forEach((l, i) => {
      if (l.group !== group || !cards) {
        group = l.group;
        const h = document.createElement('h2');
        h.className = 'set-title';
        h.lang = this.locale;
        h.textContent = this.t(`group.${l.group}`);
        cards = document.createElement('div');
        cards.className = 'cards';
        nodes.push(h, cards);
      }
      const best = this.passed[l.id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'card';
      b.classList.toggle('done', !!best);
      b.classList.toggle('current', i === current);
      b.dataset['act'] = 'open';
      b.dataset['id'] = l.id;
      if (best)
        b.title = this.t('lessons.best', {
          accuracy: best.accuracy,
          speed: this.speedWithUnit(best.cpm),
        });
      const num = document.createElement('b');
      num.textContent = best ? '✓' : String(i + 1);
      const name = document.createElement('span');
      name.className = 'lesson-name';
      name.textContent = this.name(l);
      b.append(num, name);
      cards.append(b);
    });
    list.replaceChildren(...nodes);
    $(this.root, '#course-progress').textContent = this.t('lessons.progress', {
      done,
      total: lessons.length,
    });
    $(this.root, '#course .bar i').style.transform = `scaleX(${done / lessons.length})`;
    $(this.root, '[data-act="continue"]').textContent = this.t(
      done ? 'lessons.continue' : 'lessons.start',
    );
    const { lang } = this.practice;
    if (/^(ja|zh)(-|$)/.test(lang)) this.note(this.t('lessons.latin'));
    else this.note(lang === 'ko' ? this.t('lessons.ime') : '');
  }

  private renderTheory(l: Lesson): void {
    const course = this.course;
    if (!course) return;
    const n = course.lessons.indexOf(l) + 1;
    $(this.root, '#lesson-title').textContent =
      `${this.t('lessons.number', { n })}: ${this.name(l)}`;
    const letter = (pos: string) =>
      [...course.keys.map].find(([, h]) => h.pos === pos && !h.shift && !h.altgr)?.[0] ?? '';
    $(this.root, '#lesson-text').textContent = this.t(theoryKey(l), {
      left: showLetter(letter('C04')).toLocaleUpperCase(course.profile.lang),
      right: showLetter(letter('C07')).toLocaleUpperCase(course.profile.lang),
    });
    const items = l.kind === 'keys' ? l.fresh : [];
    $(this.root, '#lesson-keys').replaceChildren(
      ...items.map((ch) => {
        const li = document.createElement('li');
        const kbd = document.createElement('kbd');
        kbd.textContent = showLetter(ch);
        const finger = fingerOf(course, ch);
        li.append(kbd, finger ? this.t(`finger.${finger}`) : '');
        const seq = course.keys.sequence(ch) ?? [];
        const hit = course.keys.map.get(ch);
        const how = course.keys.usesDead(ch)
          ? this.t('lessons.deadKey', { mark: seq[0] ?? '', letter: seq[1] ?? '' })
          : hit?.altgr
            ? this.t('lessons.withAltGr')
            : hit?.shift
              ? this.t('lessons.withShift')
              : '';
        if (how) li.append(`, ${how}`);
        return li;
      }),
    );
  }

  private async newText(): Promise<void> {
    const { course, lesson } = this;
    if (!course || !lesson) return;
    const texts = lesson.kind === 'text' ? await someTexts(this.practice.lang).catch(() => []) : [];
    if (lesson !== this.lesson) return;
    const { lessonLength, lessonOrder } = this.settings;
    this.words = exercise(course, lesson, lessonLength, texts, lessonOrder === 'random');
    this.start(this.words);
  }

  protected again(): void {
    this.start(this.words);
  }

  protected async next(): Promise<void> {
    const { course, lesson, session } = this;
    if (!course || !lesson) return;
    const passed = session?.finished && session.result().accuracy >= PASS_ACCURACY;
    const after = course.lessons[course.lessons.indexOf(lesson) + 1];
    if (!passed) await this.newText();
    else this.open(after);
  }

  protected async finished(r: Result, s: Session): Promise<void> {
    const { course, lesson } = this;
    if (!course || !lesson) return;
    const pass = r.accuracy >= PASS_ACCURACY;
    const last = course.lessons.at(-1) === lesson;
    const verdict = $(this.root, '#verdict');
    verdict.classList.toggle('ok', pass);
    verdict.textContent = pass
      ? this.t(last ? 'lessons.finished' : 'lessons.passed')
      : this.t('lessons.failed', { pass: PASS_ACCURACY });
    $(this.root, '#result [data-act="new"]').textContent = this.t(
      !pass ? 'lessons.retry' : last ? 'lessons.all' : 'lessons.nextLesson',
    );
    if (pass) {
      const best = this.passed[lesson.id];
      if (!best || r.cpm > best.cpm)
        this.passed[lesson.id] = {
          accuracy: r.accuracy,
          cpm: Math.round(r.cpm),
          at: Date.now(),
        };
      const key = this.progressKey();
      const passed = this.passed;
      const all = (await this.store.get<LessonProgress>(PROGRESS)) ?? {};
      await this.store.set(PROGRESS, { ...all, [key]: passed });
    }
    const length = course.lessons.indexOf(lesson) + 1;
    await this.store.addResult(this.record(r, { mode: 'lesson', length, ref: lesson.id }));
    if (s === this.session) await this.showGoal();
  }
}

function theoryKey(l: Lesson): MessageKey {
  if (l.kind !== 'keys') return `theory.${l.kind}`;
  switch (l.id) {
    case 'home-1':
    case 'home-2':
    case 'home-3':
    case 'home-4':
    case 'home-5':
      return `theory.${l.id}`;
  }
  return `theory.${l.group}` as MessageKey;
}
