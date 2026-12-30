import { compareWord, makeTarget, type Target, type WordState } from './compare';
import { codePoints, type Fold, folds } from './text';

export interface Profile {
  lang: string;
  dir: 'ltr' | 'rtl';
  spaced: boolean;
  fold: keyof typeof folds;
  liveComposition: boolean;
  typed: 'text' | 'reading';
  transform?: (typed: string) => {
    text: string;
    rest: string;
    restOk: (remaining: string) => boolean;
  };
}

export interface Word {
  text: string;
  reading?: string;
  br?: number;
  indent?: number;
  tokens?: string[];
}

export interface Options {
  stopOnError: 'off' | 'letter' | 'word';
  noBackspace: boolean;
  spaceToFinish: boolean;
  timeLimit: number;
  endless: boolean;
}

export const defaultOptions: Options = {
  stopOnError: 'off',
  noBackspace: false,
  spaceToFinish: false,
  timeLimit: 0,
  endless: false,
};

export interface KeyStat {
  n: number;
  e: number;
  ms: number;
}

export type Sample = [number, number, number];

export interface Result {
  cpm: number;
  raw: number;
  accuracy: number;
  correct: number;
  incorrect: number;
  extra: number;
  missed: number;
  seconds: number;
  keys: number;
  errors: number;
  samples: Sample[];
  keyStats: Record<string, KeyStat>;
}

export type Change =
  | { kind: 'none' }
  | { kind: 'reject'; value: string }
  | { kind: 'word'; index: number }
  | { kind: 'move'; from: number; index: number; value: string }
  | { kind: 'finish' };

export function matchWord(profile: Profile, target: Target, typed: string): WordState {
  const fold = folds[profile.fold];
  const tr = profile.transform;
  if (!tr) return compareWord(target, typed, profile.lang, fold);
  const { text, rest, restOk } = tr(typed);
  const state = compareWord(target, text, profile.lang, fold);
  if (rest) {
    // The tail may already be right as typed (Esperanto "u" where the word has "u", not "ŭ").
    const plain = compareWord(target, text + rest, profile.lang, fold);
    if (plain.onTrack) return plain;
    // An unconverted tail (e.g. "k" before "ka") is fine if the next unit can start with it.
    const remaining = target.units.slice(state.caret).join('');
    const ok = state.onTrack && remaining !== '' && restOk(remaining);
    if (state.caret < state.marks.length) state.marks[state.caret] = ok ? 'pending' : 'bad';
    else state.extra.push(rest);
    state.onTrack = ok;
    state.complete = false;
  }
  return state;
}

interface Slot {
  word: Word;
  target: Target;
  typed: string;
  state: WordState;
}

export class Session {
  readonly profile: Profile;
  readonly options: Options;
  private readonly now: () => number;
  private readonly fold: Fold;
  readonly slots: Slot[] = [];
  index = 0;
  lockedBefore = 0;
  started = 0;
  finished = false;
  private pausedAt = 0;
  private lastKeyAt = 0;
  keys = 0;
  errors = 0;
  private sampleKeys = 0;
  private sampleErrors = 0;
  readonly samples: Sample[] = [];
  readonly keyStats: Record<string, KeyStat> = {};

  constructor(
    words: Word[],
    profile: Profile,
    options: Partial<Options> = {},
    now = () => performance.now(),
  ) {
    this.profile = profile;
    this.options = { ...defaultOptions, ...options };
    this.now = now;
    this.fold = folds[profile.fold];
    this.addWords(words);
  }

  addWords(words: Word[]): void {
    for (const word of words) {
      const source = this.profile.typed === 'reading' ? (word.reading ?? word.text) : word.text;
      const target = makeTarget(source, this.profile.lang, this.fold);
      this.slots.push({ word, target, typed: '', state: this.compare(target, '') });
    }
  }

  get current(): Slot {
    return this.slots[this.index] as Slot;
  }

  get paused(): boolean {
    return this.pausedAt > 0;
  }

  elapsed(): number {
    if (!this.started) return 0;
    return ((this.pausedAt || this.now()) - this.started) / 1000;
  }

  private compare(target: Target, typed: string): WordState {
    return matchWord(this.profile, target, typed);
  }

  private begin(): void {
    if (this.pausedAt) this.resume();
    if (!this.started) this.started = this.now();
  }

  pause(): void {
    if (this.started && !this.finished && !this.pausedAt) this.pausedAt = this.now();
  }

  resume(): void {
    if (!this.pausedAt) return;
    const d = this.now() - this.pausedAt;
    this.started += d;
    if (this.lastKeyAt) this.lastKeyAt += d;
    this.pausedAt = 0;
  }

  canErase(): boolean {
    if (!this.options.noBackspace) return true;
    const stuck = this.options.stopOnError === 'word' || !this.profile.spaced;
    return stuck && !this.current.state.onTrack;
  }

  input(value: string, composing = false): Change {
    if (this.finished) return { kind: 'none' };
    const slot = this.current;
    const before = slot.typed;
    if (value === before) return { kind: 'none' };
    if (composing && !this.profile.liveComposition) return { kind: 'none' };
    this.begin();
    const state = this.compare(slot.target, value);
    const grew = value.length > before.length && value.startsWith(before);
    if (grew) {
      const added = codePoints(value.slice(before.length));
      // The key belongs to the unit the typed text now ends in (none if it ran past the word).
      const unit = state.extra.length
        ? -2
        : state.marks[state.caret] === 'pending'
          ? state.caret
          : state.caret - 1;
      const mark = unit >= 0 ? state.marks[unit] : undefined;
      const ok = mark === undefined ? state.onTrack : mark === 'ok' || mark === 'pending';
      this.count(added, ok, slot, unit);
      if (!state.onTrack && this.options.stopOnError === 'letter')
        return { kind: 'reject', value: before };
    } else if (value.length < before.length && !this.canErase() && before.startsWith(value)) {
      return { kind: 'reject', value: before };
    }
    slot.typed = value;
    slot.state = state;
    if (state.complete) {
      const last = this.index === this.slots.length - 1;
      if (last && !this.options.endless && !this.options.spaceToFinish) return this.finish();
      if (!this.profile.spaced && !last) return this.advance();
    }
    return { kind: 'word', index: this.index };
  }

  commit(key: 'space' | 'enter' = 'space'): Change {
    if (this.finished) return { kind: 'none' };
    const slot = this.current;
    if (!slot.typed) return { kind: 'none' };
    this.begin();
    const sepOk = !slot.word.br || key === 'enter';
    const ok = slot.state.complete && sepOk;
    if (!ok && this.options.stopOnError !== 'off') {
      this.count(1, false, slot, -1);
      return { kind: 'reject', value: slot.typed };
    }
    // The separator is correct when the word was typed to its end (missed letters are errors).
    this.count(1, sepOk && slot.state.caret === slot.target.units.length, slot, -1);
    if (this.index === this.slots.length - 1) return this.finish();
    return this.advance();
  }

  private advance(): Change {
    const from = this.index;
    this.index++;
    return { kind: 'move', from, index: this.index, value: this.current.typed };
  }

  back(): Change {
    if (this.finished || this.options.noBackspace || this.current.typed) return { kind: 'none' };
    const prev = this.index - 1;
    const slot = this.slots[prev];
    if (prev < this.lockedBefore || !slot || slot.state.complete) return { kind: 'none' };
    const from = this.index;
    this.index = prev;
    return { kind: 'move', from, index: prev, value: slot.typed };
  }

  private count(n: number, ok: boolean, slot: Slot, unit: number): void {
    const now = this.now();
    this.keys += n;
    if (!ok) this.errors += n;
    const expected =
      unit >= 0 ? slot.target.units[unit] : unit === -1 ? (slot.word.br ? '\n' : ' ') : undefined;
    if (expected) {
      const k = expected.toLocaleLowerCase(this.profile.lang);
      const s = (this.keyStats[k] ??= { n: 0, e: 0, ms: 0 });
      s.n++;
      if (!ok) s.e++;
      else if (this.lastKeyAt) s.ms += Math.min(now - this.lastKeyAt, 2000);
    }
    this.lastKeyAt = now;
  }

  tick(): Change {
    if (!this.started || this.finished || this.pausedAt) return { kind: 'none' };
    const sec = this.samples.length + 1;
    const net = (this.goodChars() / sec) * 60;
    this.samples.push([(this.keys - this.sampleKeys) * 60, this.errors - this.sampleErrors, net]);
    this.sampleKeys = this.keys;
    this.sampleErrors = this.errors;
    const limit = this.options.timeLimit;
    if (limit && (sec >= limit || this.elapsed() >= limit)) return this.finish();
    return { kind: 'none' };
  }

  needsWords(): boolean {
    return this.options.endless && this.slots.length - this.index < 20;
  }

  private goodChars(): number {
    let good = 0;
    for (let i = 0; i <= this.index && i < this.slots.length; i++) {
      const s = this.slots[i] as Slot;
      if (s.state.complete)
        good += s.target.units.length + (i < this.index && this.profile.spaced ? 1 : 0);
      else if (i === this.index && s.state.onTrack)
        good += s.state.marks.filter((m) => m === 'ok').length;
    }
    return good;
  }

  finish(): Change {
    if (this.finished) return { kind: 'none' };
    if (!this.started) this.started = this.now();
    if (this.pausedAt) this.resume();
    this.finished = true;
    return { kind: 'finish' };
  }

  result(): Result {
    const limit = this.options.timeLimit;
    const seconds = limit && this.samples.length >= limit ? limit : Math.max(0.5, this.elapsed());
    let correct = 0;
    let incorrect = 0;
    let extra = 0;
    let missed = 0;
    for (let i = 0; i <= this.index && i < this.slots.length; i++) {
      const s = this.slots[i] as Slot;
      const last = i === this.index;
      for (const m of s.state.marks) {
        if (m === 'ok') correct++;
        else if (m === 'bad') incorrect++;
        else if (!(last && limit)) missed++;
      }
      extra += s.state.extra.length;
    }
    const samples =
      this.samples.length || !this.keys
        ? this.samples
        : [[(this.keys / seconds) * 60, this.errors, (this.goodChars() / seconds) * 60] as Sample];
    return {
      cpm: (this.goodChars() / seconds) * 60,
      raw: (this.keys / seconds) * 60,
      accuracy: this.keys ? Math.round(((this.keys - this.errors) / this.keys) * 100) : 0,
      correct,
      incorrect,
      extra,
      missed,
      seconds: Math.round(seconds * 10) / 10,
      keys: this.keys,
      errors: this.errors,
      samples,
      keyStats: this.keyStats,
    };
  }
}
