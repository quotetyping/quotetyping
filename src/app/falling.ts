import { type Target, type WordState, makeTarget } from '../engine/compare';
import { type Profile, type Word, matchWord } from '../engine/session';
import { codePoints, folds } from '../engine/text';

export const LIVES = 5;
export const LEVEL_WORDS = 8;
const MAX_UNITS = 14;

export const fallTime = (level: number) => Math.max(3.5, 12 * 0.92 ** level);
export const spawnTime = (level: number) => Math.max(0.7, 2.8 * 0.9 ** level);

export interface FallingWord {
  id: number;
  word: Word;
  target: Target;
  x: number;
  y: number;
  state: WordState;
}

export class Falling {
  readonly words: FallingWord[] = [];
  lives = LIVES;
  caught = 0;
  score = 0;
  seconds = 0;
  keys = 0;
  errors = 0;
  private typed = '';
  private untilNext = 0;
  private ids = 0;
  private readonly pool: { word: Word; target: Target }[];
  private readonly profile: Profile;
  private readonly random: () => number;

  constructor(words: readonly Word[], profile: Profile, random = Math.random) {
    this.profile = profile;
    this.random = random;
    const fold = folds[profile.fold];
    this.pool = words
      .map((word) => {
        const source = profile.typed === 'reading' ? (word.reading ?? word.text) : word.text;
        return { word, target: makeTarget(source, profile.lang, fold) };
      })
      .filter((w) => w.target.key && w.target.units.length <= MAX_UNITS);
  }

  get over(): boolean {
    return this.lives <= 0;
  }

  get level(): number {
    return Math.floor(this.caught / LEVEL_WORDS);
  }

  step(dt: number): FallingWord[] {
    if (this.over) return [];
    this.seconds += dt;
    const fall = dt / fallTime(this.level);
    const landed: FallingWord[] = [];
    for (const w of this.words) {
      w.y += fall;
      if (w.y >= 1) landed.push(w);
    }
    for (const w of landed) {
      this.words.splice(this.words.indexOf(w), 1);
      this.lives--;
    }
    this.untilNext -= dt;
    // Never leave the field empty.
    if (!this.over && (this.untilNext <= 0 || !this.words.length)) this.spawn();
    return landed;
  }

  private spawn(): void {
    this.untilNext = spawnTime(this.level);
    for (let tries = 0; tries < 50; tries++) {
      const next = this.pool[Math.floor(this.random() * this.pool.length)];
      if (!next) return;
      // No word may start another one on the field: typing the short one would always catch it.
      const { key } = next.target;
      if (this.words.some(({ target: t }) => t.key.startsWith(key) || key.startsWith(t.key)))
        continue;
      this.words.push({
        ...next,
        id: this.ids++,
        x: this.place(),
        y: 0,
        state: matchWord(this.profile, next.target, this.typed),
      });
      return;
    }
  }

  private place(): number {
    const near = this.words.filter((w) => w.y < 0.3);
    let best = this.random();
    const room = (x: number) => Math.min(1, ...near.map((w) => Math.abs(w.x - x)));
    for (let i = 0; i < 5; i++) {
      const x = this.random();
      if (room(x) > room(best)) best = x;
    }
    return best;
  }

  type(value: string, hold = false): FallingWord | undefined {
    if (this.over) return undefined;
    const before = this.typed;
    this.typed = value;
    for (const w of this.words) w.state = matchWord(this.profile, w.target, value);
    if (value.length > before.length) {
      const n = codePoints(value) - codePoints(before);
      this.keys += Math.max(1, n);
      if (!this.onTrack) this.errors += Math.max(1, n);
    }
    const hit = hold ? undefined : this.words.find((w) => w.state.complete);
    if (!hit) return undefined;
    this.words.splice(this.words.indexOf(hit), 1);
    this.caught++;
    this.score += hit.target.units.length;
    this.clear();
    return hit;
  }

  clear(): void {
    this.typed = '';
    for (const w of this.words) w.state = matchWord(this.profile, w.target, '');
  }

  get onTrack(): boolean {
    return !this.typed || this.words.some((w) => w.state.onTrack);
  }
}
