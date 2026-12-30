import type { Result, Session, Word } from '../engine/session';
import { type LoadedCourse, loadCourse } from './course';
import { KeyboardView } from './keyboard';
import { needsOf, showLetter } from './lessons';
import { $, Runner } from './runner';
import type { Settings } from './settings';
import type { ResultRecord, Store } from './store';
import {
  type WeakKey,
  chosenKeys,
  letterTotals,
  practiceText,
  pressTotals,
  runsFor,
  weakKeys,
} from './weak';

export class PracticePage extends Runner {
  private readonly heatmap: KeyboardView;
  private loaded: LoadedCourse | undefined;
  private weak: WeakKey[] = [];
  private runs: ResultRecord[] = [];
  private words: Word[] = [];
  private generation = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    super(root, store, locale);
    this.heatmap = new KeyboardView($(root, '#practice-heat .kb'));
    root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset['act'];
      if (act === 'again') this.again();
      else if (act === 'new') void this.next();
    });
    store.onSettings((s) => this.onSettings(s));
    // Keys chosen by hand: saved as they are typed (no spaces), used from the next text on.
    const field = $<HTMLInputElement>(root, '#practice-keys');
    field.value = this.settings.practiceKeys;
    field.addEventListener('change', () => {
      store.saveSettings({ practiceKeys: field.value.replace(/\s+/gu, '').slice(0, 24) });
    });
  }

  private onSettings(s: Settings): void {
    const prev = this.settings;
    this.settings = s;
    if ((['lang', 'layout', 'input'] as const).some((k) => prev[k] !== s[k])) void this.load();
    else if (prev.practiceKeys !== s.practiceKeys && this.loaded) {
      $<HTMLInputElement>(this.root, '#practice-keys').value = s.practiceKeys;
      this.judge(this.runs);
      void this.next();
    } else if (this.loaded) this.again();
  }

  async load(): Promise<void> {
    const gen = ++this.generation;
    try {
      const loaded = await loadCourse(this.settings);
      const runs = await this.history(loaded);
      if (gen !== this.generation) return;
      this.loaded = loaded;
      this.practice = loaded.practice;
      this.profile = loaded.course.profile;
      this.setLayout(loaded.layout);
      this.heatmap.setLayout(loaded.layout);
      this.judge(runs);
      await this.next();
    } catch {
      if (gen !== this.generation) return;
      this.loaded = undefined;
      const el = $(this.root, '#message');
      $(el, 'span').textContent = this.t('test.loadError');
      el.hidden = false;
      this.typerEl.hidden = true;
    }
    this.root.dataset['ready'] = '1';
  }

  private async history({ practice, chosenLayout }: LoadedCourse): Promise<ResultRecord[]> {
    // Without storage (private mode) there is no history: practice common words.
    const all = await this.store.results().catch(() => []);
    return runsFor(all, practice.lang, [practice.layout, chosenLayout]);
  }

  private judge(runs: ResultRecord[]): void {
    if (!this.loaded) return;
    const { course } = this.loaded;
    this.runs = runs;
    const chosen = this.settings.practiceKeys
      ? chosenKeys(course, this.settings.practiceKeys, runs)
      : [];
    const weak = chosen.length ? chosen : weakKeys(course, runs);
    this.weak = weak ?? [];
    $(this.root, '#weak-note').textContent = this.t(
      chosen.length
        ? 'practice.chosen'
        : !weak
          ? 'practice.noData'
          : weak.length
            ? 'practice.intro'
            : 'practice.even',
    );
    const list = $(this.root, '#weak-keys');
    list.hidden = !this.weak.length;
    list.replaceChildren(
      ...this.weak.map((k) => {
        const li = document.createElement('li');
        const kbd = document.createElement('kbd');
        kbd.lang = course.profile.lang;
        kbd.textContent = showLetter(k.ch);
        li.append(
          kbd,
          this.t('practice.key', { rate: Math.round(k.rate * 100), ms: Math.round(k.ms) }),
        );
        return li;
      }),
    );
    $(this.root, '#practice-heat').hidden = !runs.length;
    this.heatmap.heat(pressTotals(runs, course.keys), ({ n, rate }) =>
      this.t('stats.keyTitle', { n, rate: Math.round(rate * 100) }),
    );
  }

  protected next(): Promise<void> {
    if (this.loaded) {
      this.words = practiceText(this.loaded.course, this.weak, this.settings.lessonLength);
      this.start(this.words);
    }
    return Promise.resolve();
  }

  protected again(): void {
    if (this.words.length) this.start(this.words);
  }

  protected async finished(r: Result, s: Session): Promise<void> {
    const loaded = this.loaded;
    if (!loaded) return;
    const record = this.record(r, { mode: 'practice', length: s.slots.length });
    this.showVerdict(record);
    await this.store.addResult(record);
    const runs = await this.history(loaded);
    if (s !== this.session) return;
    this.judge(runs);
    await this.showGoal();
  }

  private showVerdict(record: ResultRecord): void {
    const el = $(this.root, '#verdict');
    el.textContent = '';
    if (!this.loaded || !this.weak.length) return;
    const { keys } = this.loaded.course;
    const totals = letterTotals([record], (text) => needsOf(text, keys));
    let n = 0;
    let e = 0;
    let before = 0;
    for (const k of this.weak) {
      const t = totals.get(k.ch);
      if (!t) continue;
      n += t.n;
      e += t.e;
      before += t.n * (1 - k.rate);
    }
    if (!n) return;
    const now = Math.round((1 - e / n) * 100);
    const was = Math.round((before / n) * 100);
    el.textContent = this.t('practice.result', { now, was });
    el.classList.toggle('ok', now > was || now === 100);
  }
}
