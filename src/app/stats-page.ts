import { formatDuration, type MessageKey, translator } from '../i18n';
import { formatDate, languageName } from '../i18n/formats';
import { loadIndex, loadLanguages, loadLayout } from './data';
import { KeyboardView } from './keyboard';
import { Keys } from './keys';
import { resolvePractice } from './practice';
import { minutesToday, streak, summary, trend, trendSvg } from './stats';
import type { ResultRecord, Store } from './store';
import { pressTotals } from './weak';

const PAGE = 50;

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) =>
  root.querySelector(sel) as T;

export class StatsPage {
  private readonly root: HTMLElement;
  private readonly store: Store;
  private readonly locale: string;
  private readonly t: ReturnType<typeof translator>;
  private readonly kb: KeyboardView;
  private all: ResultRecord[] = [];
  private lang = '';
  private shown = PAGE;
  private heatBy: 'errors' | 'speed' = 'errors';

  constructor(root: HTMLElement, store: Store, locale: string) {
    this.root = root;
    this.store = store;
    this.locale = locale;
    this.t = translator(locale);
    this.kb = new KeyboardView($(root, '.kb'));
    root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset['act'];
      if (act === 'more') {
        this.shown += PAGE;
        this.renderHistory();
      } else if (act === 'clear') void this.clear();
      const by = (e.target as HTMLElement).closest<HTMLElement>('[data-heat]')?.dataset['heat'];
      if (by === 'errors' || by === 'speed') {
        this.heatBy = by;
        void this.renderHeat(this.results());
      }
    });
    $<HTMLSelectElement>(root, '#stats-lang').addEventListener('change', (e) => {
      this.lang = (e.target as HTMLSelectElement).value;
      this.shown = PAGE;
      void this.render();
    });
  }

  async load(): Promise<void> {
    try {
      this.all = await this.store.results();
    } catch {
      this.all = [];
    }
    const practice = await resolvePractice(this.store.settings());
    const langs = [...new Set(this.all.map((r) => r.lang))];
    this.lang = langs.includes(practice.lang) ? practice.lang : '';
    const known = new Set((await loadLanguages()).map((l) => l.lang));
    const sel = $<HTMLSelectElement>(this.root, '#stats-lang');
    sel.replaceChildren(
      new Option(this.t('stats.allLanguages'), '', false, this.lang === ''),
      ...langs
        .filter((l) => known.has(l))
        .sort()
        .map((l) => new Option(languageName(this.locale, l), l, false, l === this.lang)),
    );
    sel.hidden = langs.length < 2;
    await this.render();
  }

  private results(): ResultRecord[] {
    return this.lang ? this.all.filter((r) => r.lang === this.lang) : this.all;
  }

  private speed(cpm: number): string {
    const wpm = this.store.settings().unit === 'wpm';
    return String(Math.round(wpm ? cpm / 5 : cpm));
  }

  private async render(): Promise<void> {
    const results = this.results();
    $(this.root, '#stats-empty').hidden = this.all.length > 0;
    $(this.root, '#stats-body').hidden = this.all.length === 0;
    if (!this.all.length) return;
    const s = this.store.settings();
    const unit = this.t(`unit.${s.unit}`);
    const tests = results.filter((r) => !['lesson', 'practice', 'game'].includes(r.mode));
    const sum = summary(results);
    const speed = summary(tests);
    const field = (name: string) => $(this.root, `[data-s="${name}"]`);
    field('tests').textContent = String(sum.tests);
    field('time').textContent = formatDuration(this.locale, sum.seconds);
    field('unit-recent').textContent = `${unit}, ${this.t('stats.recent')}`;
    field('recent').textContent = this.speed(speed.recentCpm);
    field('unit-best').textContent = `${unit}, ${this.t('stats.best')}`;
    field('best').textContent = this.speed(speed.bestCpm);
    field('unit-col').textContent = unit;
    // Goal and streak count all languages: they are about practice time.
    const done = minutesToday(this.all);
    field('today').textContent = s.dailyGoal
      ? this.t('stats.goal', { done, goal: s.dailyGoal })
      : this.t('stats.goalOff', { done });
    field('streak-tile').hidden = !s.streak;
    field('streak').textContent = this.t('stats.days', {
      count: streak(this.all, s.dailyGoal),
    });
    // Chart markup is built from numbers only.
    const { byDay, points } = trend(tests);
    field('trend').innerHTML = trendSvg(points, s.unit === 'wpm' ? 5 : 1);
    field('trend-note').textContent =
      points.length < 2 ? '' : this.t(byDay ? 'stats.byDay' : 'stats.byTest');
    await this.renderHeat(results);
    this.renderHistory();
  }

  private async renderHeat(results: ResultRecord[]): Promise<void> {
    const by = this.heatBy;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-heat]'))
      b.setAttribute('aria-checked', String(b.dataset['heat'] === by));
    $(this.root, '[data-s="keys-hint"]').textContent = this.t(
      by === 'errors' ? 'stats.keysHint' : 'stats.keysHintSpeed',
    );
    const practice = await resolvePractice(this.store.settings());
    const lang = this.lang || practice.lang;
    const layoutId =
      lang === practice.lang ? practice.layout : ((await loadIndex(lang)).layouts[0] ?? '');
    const forLayout = results.filter((r) => r.lang === lang && r.layout === layoutId);
    const layout = await loadLayout(layoutId).catch(() => undefined);
    if (!layout) return;
    this.kb.setLayout(layout);
    this.kb.heat(
      pressTotals(forLayout, new Keys(layout, true)),
      ({ n, rate, ms }) =>
        by === 'errors'
          ? this.t('stats.keyTitle', { n, rate: Math.round(rate * 100) })
          : this.t('stats.keyTitleSpeed', { n, ms: Math.round(ms) }),
      by,
    );
  }

  private renderHistory(): void {
    const results = this.results();
    const rows = results.slice(0, this.shown).map((r) => {
      const tr = document.createElement('tr');
      const cell = (text: string, num = false) => {
        const td = document.createElement('td');
        td.textContent = text;
        if (num) td.className = 'num';
        tr.append(td);
      };
      cell(formatDate(this.locale, r.at, 'medium'));
      const mode = this.t(`mode.${r.mode}` as MessageKey);
      const length = ['words', 'time', 'lesson', 'practice'].includes(r.mode) ? ` ${r.length}` : '';
      cell(`${mode}${length}${this.lang ? '' : ` · ${r.lang}`}`);
      cell(this.speed(r.cpm), true);
      cell(`${r.accuracy}%`, true);
      return tr;
    });
    $(this.root, '.history tbody').replaceChildren(...rows);
    $(this.root, '[data-act="more"]').hidden = results.length <= this.shown;
  }

  private async clear(): Promise<void> {
    if (!confirm(this.t('stats.clearConfirm'))) return;
    await this.store.clearResults();
    this.all = [];
    await this.render();
  }
}
