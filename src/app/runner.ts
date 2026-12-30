import { profileFor } from '../engine/profiles';
import { type Options, type Profile, type Result, Session, type Word } from '../engine/session';
import { graphemes } from '../engine/text';
import { type MessageKey, translator } from '../i18n';
import { formatDate, languageName } from '../i18n/formats';
import type { Layout } from '../data/types';
import { loadIndex, loadLayout } from './data';
import { KeyboardView } from './keyboard';
import { SwapWatch, layoutSwaps } from './layout-swaps';
import { Keys } from './keys';
import type { Practice } from './practice';
import { type RecordCheck, chartSvg, keyLabel, worstKeys } from './result';
import type { Settings } from './settings';
import { keySound } from './sound';
import { minutesToday, streak } from './stats';
import type { ResultRecord, Store } from './store';
import { Typer, onTouch } from './typer';

export const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) =>
  root.querySelector(sel) as T;

const SCRIPTS = [
  'Latin',
  'Cyrillic',
  'Greek',
  'Arabic',
  'Hebrew',
  'Armenian',
  'Georgian',
  'Devanagari',
  'Bengali',
  'Tamil',
  'Thai',
  'Hangul',
  'Hiragana',
  'Katakana',
  'Han',
].map((s) => [s, new RegExp(`\\p{Script=${s}}`, 'u')] as const);
export const scriptOf = (ch: string) => SCRIPTS.find(([, re]) => re.test(ch))?.[0] ?? '';

export abstract class Runner {
  protected readonly root: HTMLElement;
  protected readonly store: Store;
  protected readonly locale: string;
  protected readonly t: ReturnType<typeof translator>;
  protected readonly typerEl: HTMLElement;
  protected readonly kb: KeyboardView;
  protected typer: Typer | undefined;
  protected session: Session | undefined;
  protected profile: Profile = profileFor('en');
  protected practice: Practice = { lang: 'en', layout: '', input: 'native', list: '' };
  protected settings: Settings;
  private keys: Keys | undefined;
  protected readonly typable = (s: string): boolean => !this.keys || this.keys.all(s) !== undefined;
  private liveTimer = 0;
  private wrongScript = 0;
  private swaps: ReadonlyMap<string, string> = new Map();
  private swapWatch = new SwapWatch(new Map());
  private layoutId = '';
  private checkedChars = 0;
  private caps = false;
  private shown: { record: ResultRecord; isNew: boolean } | undefined;

  constructor(root: HTMLElement, store: Store, locale: string) {
    this.root = root;
    this.store = store;
    this.locale = locale;
    this.t = translator(locale);
    this.settings = store.settings();
    this.typerEl = $(root, '#typer');
    this.kb = new KeyboardView($(root, '.kb'));
    $(root, '#result [data-share="open"]').addEventListener('click', () => void this.share());
    // The same as Tab, for those who do not know the key and for phones.
    const fresh = root.querySelector('[data-act="fresh"]');
    fresh?.addEventListener('click', () => void this.next());
    // The text keeps the focus (and a phone its keyboard) while the button is pressed.
    fresh?.addEventListener('mousedown', (e) => e.preventDefault());
    addEventListener('blur', () => this.onBlur());
    addEventListener('keydown', (e) => this.onPageKey(e));
  }

  protected abstract next(): Promise<void>;
  protected abstract again(): void;
  protected abstract finished(result: Result, session: Session): Promise<void>;
  protected moreWords?(session: Session): Promise<void>;
  protected moved?(session: Session): void;
  protected isCode(): boolean {
    return false;
  }

  protected options(): Partial<Options> {
    const s = this.settings;
    return { stopOnError: s.stopErr, noBackspace: s.noBack, spaceToFinish: s.spaceFinish };
  }

  protected view() {
    // Code keeps its lines: always the rows layout.
    const layout = this.isCode() ? ('rows' as const) : this.settings.view;
    return { layout, hideExtra: this.settings.hideExtra };
  }

  protected start(words: Word[]): void {
    this.session = new Session(words, this.profile, this.options());
    $(this.root, '#message').hidden = true;
    this.typerEl.hidden = false;
    $(this.root, '#result').hidden = true;
    if (!this.typer) {
      this.typerEl.classList.toggle('code', this.isCode());
      this.typer = new Typer(this.typerEl, this.session, this.view());
      this.typer.on((e) => {
        switch (e.type) {
          case 'start':
            this.onStart();
            break;
          case 'key':
            this.onKey(e.ok);
            break;
          case 'reject':
            this.onKey(false);
            break;
          case 'move':
            this.onMove();
            break;
          case 'finish':
            void this.onFinish();
            break;
          case 'caps':
            this.setCaps(e.on);
            break;
          case 'tab':
            void this.next();
            break;
          case 'escape':
            this.again();
            break;
          case 'enter':
            break;
          case 'code':
            break;
        }
      });
      this.typer.input.addEventListener('focus', () => this.setFocused(true));
      this.typer.input.addEventListener('blur', () => this.setFocused(false));
    } else {
      this.typerEl.classList.toggle('code', this.isCode());
      this.typer.setView(this.view());
      this.typer.load(this.session);
    }
    this.wrongScript = 0;
    this.swapWatch = new SwapWatch(this.swaps);
    this.checkedChars = 0;
    this.hideWarn('layout');
    this.updateProgress();
    this.showNextKey();
    this.setFocused(document.activeElement === this.typer.input);
    this.typer.focus();
  }

  private onStart(): void {
    document.body.classList.add('typing');
    window.clearInterval(this.liveTimer);
    this.liveTimer = window.setInterval(() => this.updateProgress(), 500);
  }

  private onKey(ok: boolean): void {
    keySound(this.settings, ok);
    this.checkScript();
    this.updateProgress();
    this.showNextKey();
  }

  private onMove(): void {
    this.checkedChars = 0;
    const s = this.session;
    if (s) this.moved?.(s);
    if (s?.needsWords()) void this.moreWords?.(s);
    this.updateProgress();
    this.showNextKey();
  }

  private async onFinish(): Promise<void> {
    const s = this.session;
    if (!s) return;
    window.clearInterval(this.liveTimer);
    document.body.classList.remove('typing');
    this.updateProgress();
    this.kb.show('');
    const r = s.result();
    this.showResult(r);
    if (!s.keys) return;
    try {
      await this.finished(r, s);
    } catch {
      // Storage unavailable (private mode, storage full): the result is still shown.
    }
  }

  protected record(
    r: Result,
    extra: Pick<ResultRecord, 'mode' | 'length'> & { ref?: string | undefined },
  ): ResultRecord {
    const { ref, ...rest } = extra;
    const record = {
      ...r,
      at: Date.now(),
      ...this.practice,
      ...rest,
      ...(ref ? { ref } : {}),
    };
    this.shown = { record, isNew: false };
    $(this.root, '#result [data-share="open"]').hidden = false;
    return record;
  }

  protected shareDetails(r: ResultRecord): string[] {
    const lang = languageName(this.locale, r.lang);
    const kind =
      r.mode === 'words'
        ? this.t('unit.words', { count: r.length })
        : r.mode === 'time'
          ? this.t('unit.seconds', { count: r.length })
          : r.mode === 'lesson'
            ? this.t('lessons.number', { n: r.length })
            : this.t(`mode.${r.mode}` as MessageKey);
    return [lang, kind];
  }

  private async share(): Promise<void> {
    if (!this.shown) return;
    const { record, isNew } = this.shown;
    const { unit } = this.settings;
    const other = unit === 'wpm' ? 'cpm' : 'wpm';
    const inUnit = (u: 'cpm' | 'wpm') =>
      String(Math.round(u === 'wpm' ? record.cpm / 5 : record.cpm));
    const details = this.shareDetails(record);
    const day = new Date(record.at);
    const iso = [day.getFullYear(), day.getMonth() + 1, day.getDate()]
      .map((n) => String(n).padStart(2, '0'))
      .join('-');
    const dialog = $<HTMLDialogElement>(this.root, '#share');
    try {
      const { openShare } = await import('./share');
      await openShare(
        dialog,
        {
          speed: inUnit(unit),
          unit: this.t(`unit.${unit}`),
          alt: `${inUnit(other)} ${this.t(`unit.${other}`)}`,
          accuracy: record.accuracy,
          accuracyLabel: this.t('result.accuracy'),
          details,
          date: formatDate(this.locale, day, 'long'),
          badge: isNew ? this.t('record.new') : '',
          samples: record.samples,
        },
        {
          alt: this.t('share.alt', {
            speed: this.speedWithUnit(record.cpm),
            accuracy: record.accuracy,
            details: details.join(', '),
          }),
          copied: this.t('share.copied'),
          failed: this.t('share.failed'),
        },
        `quotetyping-${iso}.png`,
      );
    } catch {
      // The network dropped before the code was loaded, or no canvas: the result itself stays.
      $(this.root, '#result [data-r="goal"]').textContent = this.t('test.loadError');
    }
  }

  private speed(cpm: number): string {
    return this.settings.unit === 'wpm' ? String(Math.round(cpm / 5)) : String(Math.round(cpm));
  }

  protected speedWithUnit(cpm: number): string {
    return `${this.speed(cpm)} ${this.t(`unit.${this.settings.unit}`)}`;
  }

  private showReport(): void {
    const link = this.root.querySelector<HTMLAnchorElement>('#result [data-report]');
    const words = this.session?.slots.map((s) => s.word.text) ?? [];
    if (!link || !words.length) return;
    const body = this.t('report.body', {
      text: words.join(' ').slice(0, 1500),
      lang: this.practice.lang,
      page: location.href,
    });
    const to = link.dataset['report'] ?? '';
    link.href = `mailto:${to}?subject=${encodeURIComponent(this.t('report.subject'))}&body=${encodeURIComponent(body)}`;
    link.hidden = false;
  }

  private showResult(r: Result): void {
    const el = $(this.root, '#result');
    const field = (name: string) => $(el, `[data-r="${name}"]`);
    this.shown = undefined;
    $(el, '[data-share="open"]').hidden = true;
    this.showReport();
    const unit = this.settings.unit;
    const other = unit === 'wpm' ? 'cpm' : 'wpm';
    const otherValue = unit === 'wpm' ? Math.round(r.cpm) : Math.round(r.cpm / 5);
    field('speed').textContent = this.speed(r.cpm);
    field('unit').textContent = this.t(`unit.${unit}`);
    field('alt').textContent = `${otherValue} ${this.t(`unit.${other}`)}`;
    field('acc').textContent = `${r.accuracy}%`;
    field('raw').textContent = this.speedWithUnit(r.raw);
    field('chars').textContent = `${r.correct} / ${r.incorrect} / ${r.extra} / ${r.missed}`;
    field('time').textContent = this.t('result.seconds', { n: Math.round(r.seconds) });
    field('record').textContent = '';
    field('record').classList.remove('new');
    field('goal').textContent = '';
    // Chart markup is built from numbers only.
    field('chart').innerHTML = chartSvg(r.samples, unit === 'wpm' ? 5 : 1, this.locale);
    const worst = worstKeys(r.keyStats);
    const errors = field('errors');
    if (!worst.length) errors.textContent = r.keys ? this.t('result.noErrors') : '';
    else {
      const names = { space: this.t('key.space'), enter: this.t('key.enter') };
      errors.replaceChildren(
        `${this.t('result.errors')}: `,
        ...worst.flatMap(([k, n]) => {
          const kbd = document.createElement('kbd');
          kbd.textContent = keyLabel(k, names);
          return [kbd, `×${n} `];
        }),
      );
    }
    this.typerEl.hidden = true;
    el.hidden = false;
    $<HTMLButtonElement>(el, '[data-act="new"]').focus();
  }

  protected async showGoal(): Promise<void> {
    const el = $(this.root, '#result [data-r="goal"]');
    const { dailyGoal, streak: showStreak } = this.settings;
    if (!dailyGoal && !showStreak) {
      el.textContent = '';
      return;
    }
    const history = await this.store.results();
    const done = minutesToday(history);
    const parts: string[] = [];
    if (dailyGoal)
      parts.push(
        done >= dailyGoal ? this.t('goal.done') : this.t('goal.today', { done, goal: dailyGoal }),
      );
    if (showStreak) {
      const days = streak(history, dailyGoal);
      if (days) parts.push(this.t('goal.streak', { days: this.t('stats.days', { count: days }) }));
    }
    el.textContent = parts.join(' · ');
    el.classList.toggle('new', !!dailyGoal && done >= dailyGoal);
  }

  protected showRecord(c: RecordCheck): void {
    const el = $(this.root, '#result [data-r="record"]');
    el.classList.toggle('new', c.isNew);
    if (this.shown) this.shown.isNew = c.isNew;
    if (c.isNew)
      el.textContent = c.previous
        ? this.t('record.newWas', { speed: this.speedWithUnit(c.previous.cpm) })
        : this.t('record.new');
    else if (c.previous)
      el.textContent = this.t('record.best', {
        speed: this.speedWithUnit(c.previous.cpm),
        accuracy: c.previous.accuracy,
      });
  }

  private updateProgress(): void {
    const s = this.session;
    if (!s) return;
    const bar = $(this.root, '.progress .bar i');
    const counter = $(this.root, '#counter');
    const limit = s.options.timeLimit;
    if (limit) {
      const left = Math.max(0, Math.ceil(limit - s.elapsed()));
      counter.textContent = String(left);
      bar.style.transform = `scaleX(${Math.min(1, s.elapsed() / limit)})`;
    } else {
      const total = s.slots.length;
      const done = s.finished ? total : Math.min(s.index, total);
      counter.textContent = `${done} / ${total}`;
      bar.style.transform = `scaleX(${total ? done / total : 0})`;
    }
    const live = $(this.root, '#live');
    const mode = this.settings.live;
    if (mode === 'off' || !s.started || s.finished) live.textContent = '';
    else {
      const r = s.result();
      const sp = `${this.speed(r.cpm)} ${this.t(`unit.${this.settings.unit}`)}`;
      live.textContent = mode === 'full' ? `${sp} · ${r.accuracy}%` : sp;
    }
  }

  protected setLayout(layout: Layout): void {
    this.kb.setLayout(layout);
    this.keys = new Keys(layout);
    this.layoutId = layout.id;
    void this.loadSwaps(layout);
  }

  private nextChar(): string {
    const s = this.session;
    if (!s || s.finished || !s.current.state.onTrack) return '';
    const { state, target, typed, word } = s.current;
    const unit = target.units[state.caret];
    if (unit === undefined) return word.br ? '\n' : s.profile.spaced ? ' ' : '';
    // Part of a character may be typed already (accent, Korean syllable).
    const part = state.marks[state.caret] === 'pending';
    const last = part ? (graphemes(typed, s.profile.lang).at(-1) ?? '') : '';
    return this.keys?.next(unit, last) ?? '';
  }

  protected showNextKey(): void {
    if (this.profile.typed === 'reading' || this.profile.transform) return this.kb.show('');
    this.kb.show(this.nextChar());
  }

  private warnings = new Map<string, string>();

  private showWarn(id: string, text: string): void {
    this.warnings.set(id, text);
    this.renderWarn();
  }

  private hideWarn(id: string): void {
    if (this.warnings.delete(id)) this.renderWarn();
  }

  private renderWarn(): void {
    const el = $(this.root, '#warn');
    el.textContent = [...this.warnings.values()].join(' · ');
    el.hidden = this.warnings.size === 0;
  }

  private setCaps(on: boolean): void {
    if (on === this.caps) return;
    this.caps = on;
    if (on && this.settings.warnCaps) this.showWarn('caps', this.t('warn.caps'));
    else this.hideWarn('caps');
  }

  private async loadSwaps(layout: Layout): Promise<void> {
    const ids = new Set(['en-windows']);
    try {
      const own = (await loadIndex(this.locale.split('-')[0] ?? 'en')).layouts[0];
      if (own) ids.add(own);
      ids.delete(layout.id);
      const others = await Promise.all([...ids].map((id) => loadLayout(id)));
      if (this.layoutId !== layout.id) return; // another layout was chosen meanwhile
      this.swaps = layoutSwaps(layout, others);
      this.swapWatch = new SwapWatch(this.swaps);
    } catch {
      // No data (offline): only the check of the script stays.
    }
  }

  private checkScript(): void {
    const s = this.session;
    if (!s || !this.settings.warnLayout || s.profile.transform || s.profile.typed === 'reading')
      return;
    const chars = graphemes(s.current.typed, s.profile.lang);
    const units = s.current.target.units;
    // Phone keyboards and autocomplete may add several characters at once.
    const from = Math.max(0, Math.min(this.checkedChars, chars.length - 1));
    this.checkedChars = chars.length;
    for (let i = from; i < chars.length; i++) {
      const a = scriptOf(chars[i] ?? '');
      const want = units[i];
      const b = want ? scriptOf(want) : '';
      if (!a || !b) continue;
      if (a !== b) {
        if (++this.wrongScript >= 3) this.showWarn('layout', this.t('warn.layout'));
        continue;
      }
      this.wrongScript = 0;
      if (this.swapWatch.see(chars[i] ?? '', want ?? ''))
        this.showWarn('layout', this.t('warn.layout'));
      else if (!this.swapWatch.suspected) this.hideWarn('layout');
    }
  }

  private setFocused(on: boolean): void {
    const over = $(this.root, '#over');
    const paused = !!this.session?.paused;
    over.textContent = this.t(
      onTouch()
        ? paused
          ? 'test.pausedTouch'
          : 'test.startTouch'
        : paused
          ? 'test.paused'
          : 'test.start',
    );
    this.root.classList.toggle('blurred', !on);
    if (!on) document.body.classList.remove('typing');
    else if (this.session?.started && !this.session.finished) document.body.classList.add('typing');
  }

  private onBlur(): void {
    if (this.settings.pauseBlur && this.session?.started && !this.session.finished)
      this.typer?.pause();
    this.setFocused(false);
  }

  private onPageKey(e: KeyboardEvent): void {
    if (!this.typer || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.typerEl.hidden || document.activeElement === this.typer.input) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select, button, a, [contenteditable]')) return;
    if (e.key.length === 1 || (e.key === 'Tab' && !e.shiftKey)) {
      if (e.key === 'Tab') e.preventDefault();
      this.typer.focus(true);
    }
  }
}
