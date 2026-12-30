import { formatNumber } from '../i18n/formats';
import { profileFor } from '../engine/profiles';
import type { Options, Result, Session } from '../engine/session';
import { loadLayout, loadWords } from './data';
import { GAMES, type Games, type Track, fasterGhost, ghostAt, ghostTime, noGames } from './games';
import { pickFrom } from './generate';
import { resolvePractice } from './practice';
import { $, Runner } from './runner';
import type { Settings } from './settings';
import type { ResultRecord, Store } from './store';

const TIER = 1000;
const WORDS = 30;

export class RacePage extends Runner {
  private track: Track | undefined;
  private times: number[] = [];
  private generation = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    super(root, store, locale);
    root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset['act'];
      if (act === 'again') this.again();
      else if (act === 'new') void this.newText();
    });
    store.onSettings((s) => this.onSettings(s));
  }

  private onSettings(s: Settings): void {
    const prev = this.settings;
    this.settings = s;
    if ((['lang', 'layout', 'input'] as const).some((k) => prev[k] !== s[k])) void this.load();
    else if (this.track) this.again();
  }

  async load(): Promise<void> {
    const gen = ++this.generation;
    this.track = undefined;
    try {
      const practice = await resolvePractice(this.settings);
      const layout = await loadLayout(practice.layout);
      const saved = (await this.games()).race[`${practice.lang}/${practice.input}`];
      if (gen !== this.generation) return;
      this.practice = practice;
      this.profile = profileFor(practice.lang, practice.input);
      this.setLayout(layout);
      if (saved?.words.length) {
        this.track = saved;
        this.again();
      } else await this.newText();
    } catch {
      if (gen === this.generation) this.failed();
    }
    this.root.dataset['ready'] = '1';
  }

  private failed(): void {
    const el = $(this.root, '#message');
    $(el, 'span').textContent = this.t('test.loadError');
    el.hidden = false;
    this.typerEl.hidden = true;
  }

  private async games(): Promise<Games> {
    return { ...noGames(), ...(await this.store.get<Games>(GAMES).catch(() => undefined)) };
  }

  private async save(track: Track): Promise<void> {
    const games = await this.games();
    games.race[`${this.practice.lang}/${this.practice.input}`] = track;
    await this.store.set(GAMES, games);
  }

  private async newText(): Promise<void> {
    const gen = this.generation;
    try {
      const list = await loadWords(this.practice.lang, TIER);
      if (gen !== this.generation) return;
      this.track = { words: pickFrom(list, WORDS) };
      this.again();
    } catch {
      this.failed();
    }
  }

  protected override options(): Partial<Options> {
    const stopOnError = this.settings.stopErr === 'letter' ? 'letter' : 'word';
    // Without Backspace a wrong word could never be fixed.
    return { stopOnError, noBackspace: false, spaceToFinish: false };
  }

  protected next(): Promise<void> {
    this.again();
    return Promise.resolve();
  }

  protected again(): void {
    if (!this.track) return;
    this.times = [];
    const { ghost } = this.track;
    $(this.root, '#race-note').textContent = ghost
      ? this.t('race.ready', { time: this.seconds(ghostTime(ghost)) })
      : this.t('race.first');
    $(this.root, '#ghost-lane').hidden = !ghost;
    this.start(this.track.words);
    this.lanes();
    requestAnimationFrame(() => this.frame(this.session));
  }

  private seconds(s: number): string {
    return formatNumber(this.locale, s, 1);
  }

  private frame(s: Session | undefined): void {
    if (!s || s !== this.session || s.finished) return;
    this.lanes();
    requestAnimationFrame(() => this.frame(s));
  }

  private lanes(): void {
    const s = this.session;
    if (!s) return;
    const total = s.slots.length;
    const { caret, marks } = s.current.state;
    const mine = s.finished ? total : s.index + caret / (marks.length + 1);
    $(this.root, '#my-lane i').style.transform = `scaleX(${mine / total})`;
    const ghost = this.track?.ghost;
    if (!ghost) return;
    const at = ghostAt(ghost, s.elapsed());
    $(this.root, '#ghost-lane i').style.transform = `scaleX(${at / total})`;
    this.typer?.mark(s.started && at < total ? Math.floor(at) : -1);
  }

  protected override moved(s: Session): void {
    this.times[s.index - 1] = s.elapsed();
  }

  protected override shareDetails(r: ResultRecord): string[] {
    return [super.shareDetails(r)[0] ?? '', this.t('race.title')];
  }

  protected async finished(r: Result, s: Session): Promise<void> {
    const track = this.track;
    if (!track) return;
    const time = s.elapsed();
    this.times[s.slots.length - 1] = time;
    this.lanes();
    const old = track.ghost;
    const run = { times: [...this.times], at: Date.now() };
    const ghost = fasterGhost(old, run);
    const won = !!old && ghost === run;
    const gap = old ? this.seconds(Math.abs(ghostTime(old) - time)) : '';
    const verdict = $(this.root, '#verdict');
    verdict.classList.toggle('ok', won);
    verdict.textContent = !old
      ? this.t('race.saved', { time: this.seconds(time) })
      : this.t(won ? 'race.won' : 'race.lost', { time: gap });
    $(this.root, '#result [data-act="again"]').focus();
    const record = this.record(r, { mode: 'game', length: s.slots.length, ref: 'race' });
    this.track = { ...track, ghost };
    if (ghost !== old) await this.save(this.track);
    await this.store.addResult(record);
    if (s === this.session) await this.showGoal();
  }
}
