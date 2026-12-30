import { profileFor } from '../engine/profiles';
import type { Profile, Word } from '../engine/session';
import { translator } from '../i18n';
import { loadWords } from './data';
import { Falling, type FallingWord, LIVES } from './falling';
import { GAMES, type Games, noGames } from './games';
import { type Practice, resolvePractice } from './practice';
import { $ } from './runner';
import type { Settings } from './settings';
import { keySound } from './sound';
import type { Store } from './store';

const TIER = 1000;
const MAX_STEP = 0.1;

export class FallingPage {
  private readonly root: HTMLElement;
  private readonly store: Store;
  private readonly t: ReturnType<typeof translator>;
  private readonly field: HTMLElement;
  private readonly input: HTMLInputElement;
  private settings: Settings;
  private practice: Practice | undefined;
  private profile: Profile = profileFor('en');
  private words: Word[] = [];
  private game: Falling | undefined;
  private running = false;
  private last = 0;
  private readonly els = new Map<number, HTMLElement>();
  private generation = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    this.root = root;
    this.store = store;
    this.t = translator(locale);
    this.settings = store.settings();
    this.field = $(root, '#field');
    this.input = $<HTMLInputElement>(root, '#line');
    $(root, '[data-act="play"]').addEventListener('click', () => this.play());
    this.field.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      if (this.game) this.input.focus({ preventScroll: true });
    });
    this.input.addEventListener('input', (e) => this.onInput((e as InputEvent).isComposing));
    this.input.addEventListener('compositionend', () => this.onInput(false));
    this.input.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') e.preventDefault();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') this.submit();
      else if (e.key === 'Escape') this.pause();
      else return;
      e.preventDefault();
    });
    this.input.addEventListener('blur', () => this.pause());
    addEventListener('blur', () => this.pause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    store.onSettings((s) => {
      const prev = this.settings;
      this.settings = s;
      if ((['lang', 'layout', 'input'] as const).some((k) => prev[k] !== s[k])) void this.load();
    });
  }

  async load(): Promise<void> {
    const gen = ++this.generation;
    this.stop();
    try {
      const practice = await resolvePractice(this.settings);
      const list = await loadWords(practice.lang, TIER);
      if (gen !== this.generation) return;
      this.practice = practice;
      this.profile = profileFor(practice.lang, practice.input);
      this.words = list.words.map((text, i) => {
        const reading = list.readings?.[i];
        return reading ? { text, reading } : { text };
      });
      this.field.lang = this.input.lang = practice.lang;
      this.input.dir = this.profile.dir;
      this.overlay(this.t('falling.ready'), this.t('falling.start'));
      $(this.root, '#falling-hint').textContent = this.t(
        this.waitsForSpace() ? 'falling.hintSpace' : 'falling.hint',
      );
    } catch {
      if (gen !== this.generation) return;
      this.words = [];
      this.overlay(this.t('test.loadError'), '');
    }
    await this.showBest();
    this.root.dataset['ready'] = '1';
  }

  private waitsForSpace(): boolean {
    return !this.profile.liveComposition || this.profile.fold === 'hangul';
  }

  private play(): void {
    if (!this.words.length) return;
    if (!this.game || this.game.over) {
      this.clearField();
      this.game = new Falling(this.words, this.profile);
      this.input.value = '';
    }
    $(this.root, '#over').hidden = true;
    this.input.disabled = false;
    this.field.scrollIntoView({ block: 'nearest' });
    // Let the browser scroll: a phone keyboard must not cover the line.
    this.input.focus();
    document.body.classList.add('typing');
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame((now) => this.frame(now));
  }

  private pause(): void {
    if (!this.running) return;
    this.running = false;
    document.body.classList.remove('typing');
    this.overlay(this.t('falling.paused'), this.t('falling.resume'));
  }

  private stop(): void {
    this.running = false;
    document.body.classList.remove('typing');
    this.game = undefined;
    this.clearField();
    this.input.value = '';
    this.input.disabled = true;
    this.status();
  }

  private clearField(): void {
    for (const el of this.els.values()) el.remove();
    this.els.clear();
  }

  private frame(now: number): void {
    const game = this.game;
    if (!this.running || !game) return;
    const dt = Math.min(MAX_STEP, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const landed = game.step(dt);
    for (const w of landed) this.remove(w, 'landed');
    if (landed.length) keySound(this.settings, false);
    this.draw();
    if (game.over) void this.finish();
    else requestAnimationFrame((next) => this.frame(next));
  }

  private onInput(composing: boolean): void {
    const game = this.game;
    if (!this.running || !game) return;
    // Text that an input method has not handed over yet means nothing to compare.
    if (composing && !this.profile.liveComposition) return;
    const { value } = this.input;
    if (/\s$/u.test(value)) return this.submit();
    const { errors, keys } = game;
    const hit = game.type(value, composing && this.waitsForSpace());
    if (game.keys > keys) keySound(this.settings, game.errors === errors);
    if (hit) this.caught(hit);
    this.draw();
  }

  private submit(): void {
    const game = this.game;
    if (!this.running || !game) return;
    const hit = game.type(this.input.value.trim());
    if (hit) this.caught(hit);
    else {
      game.clear();
      this.input.value = '';
    }
    this.draw();
  }

  private caught(w: FallingWord): void {
    this.input.value = '';
    this.remove(w, 'caught');
  }

  private remove(w: FallingWord, how: 'caught' | 'landed'): void {
    const el = this.els.get(w.id);
    if (!el) return;
    this.els.delete(w.id);
    el.classList.add(how);
    window.setTimeout(() => el.remove(), 250);
  }

  private draw(): void {
    const game = this.game;
    if (!game) return;
    const { clientWidth, clientHeight } = this.field;
    for (const w of game.words) {
      let el = this.els.get(w.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'falling-word';
        el.dir = this.profile.dir;
        this.els.set(w.id, el);
        this.field.append(el);
      }
      this.paint(el, w);
      const x = w.x * Math.max(0, clientWidth - el.offsetWidth);
      const y = w.y * (clientHeight - el.offsetHeight);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    this.input.classList.toggle('bad', !game.onTrack);
    this.status();
  }

  private paint(el: HTMLElement, w: FallingWord): void {
    const done = w.state.onTrack ? w.state.marks.filter((m) => m === 'ok').length : 0;
    if (el.dataset['done'] === String(done)) return;
    el.dataset['done'] = String(done);
    const ok = document.createElement('span');
    ok.className = 'ok';
    ok.textContent = w.target.units.slice(0, done).join('');
    el.replaceChildren(ok, w.target.units.slice(done).join(''));
    if (w.word.reading && w.word.reading !== w.word.text) {
      const small = document.createElement('small');
      small.textContent = w.word.text;
      el.prepend(small);
    }
  }

  private status(): void {
    const game = this.game;
    const lives = game?.lives ?? LIVES;
    const set = (id: string, text: string) => {
      const el = $(this.root, id);
      if (el.textContent !== text) el.textContent = text;
    };
    set('#score', this.t('falling.score', { n: game?.score ?? 0 }));
    set('#level', this.t('falling.level', { n: (game?.level ?? 0) + 1 }));
    set('#lives', '♥'.repeat(lives) + '♡'.repeat(LIVES - lives));
    $(this.root, '#lives').setAttribute('aria-label', this.t('falling.lives', { count: lives }));
  }

  private overlay(text: string, button: string): void {
    $(this.root, '#over').hidden = false;
    $(this.root, '#over-text').textContent = text;
    const b = $(this.root, '[data-act="play"]');
    b.textContent = button;
    b.hidden = !button;
  }

  private async games(): Promise<Games> {
    return { ...noGames(), ...(await this.store.get<Games>(GAMES).catch(() => undefined)) };
  }

  private async showBest(): Promise<void> {
    const best = (await this.games()).falling[this.practice?.lang ?? ''];
    $(this.root, '#best').textContent = best ? this.t('falling.best', { n: best.score }) : '';
  }

  private async finish(): Promise<void> {
    const { game, practice } = this;
    if (!game || !practice) return;
    this.running = false;
    document.body.classList.remove('typing');
    this.clearField();
    this.input.value = '';
    this.input.disabled = true;
    const games = await this.games();
    const old = games.falling[practice.lang];
    const isBest = game.score > (old?.score ?? 0);
    this.overlay(
      [
        this.t('falling.over', { count: game.caught }),
        this.t('falling.score', { n: game.score }),
        isBest ? this.t('record.new') : '',
      ]
        .filter(Boolean)
        .join(' · '),
      this.t('falling.again'),
    );
    $(this.root, '[data-act="play"]').focus();
    try {
      if (isBest) {
        games.falling[practice.lang] = { score: game.score, words: game.caught, at: Date.now() };
        await this.store.set(GAMES, games);
      }
      if (game.keys) await this.saveResult(game, practice);
    } catch {
      // Storage unavailable: the score is still on the screen.
    }
    await this.showBest();
  }

  private async saveResult(game: Falling, practice: Practice): Promise<void> {
    const perMinute = 60 / Math.max(0.5, game.seconds);
    await this.store.addResult({
      ...practice,
      at: Date.now(),
      cpm: game.score * perMinute,
      raw: game.keys * perMinute,
      accuracy: Math.round(((game.keys - game.errors) / game.keys) * 100),
      correct: game.score,
      incorrect: game.errors,
      extra: 0,
      missed: 0,
      seconds: Math.round(game.seconds * 10) / 10,
      keys: game.keys,
      errors: game.errors,
      samples: [],
      keyStats: {},
      mode: 'game',
      length: game.caught,
      ref: 'falling',
    });
  }
}
