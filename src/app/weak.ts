import type { KeyStat, Word } from '../engine/session';
import { kanaToRomaji } from '../engine/romaji';
import type { Keys } from './keys';
import { type Course, drill, needsOf } from './lessons';
import type { ResultRecord } from './store';

type Random = () => number;

export interface WeakKey {
  ch: string;
  rate: number;
  ms: number;
  score: number;
}

const HALF_LIFE = 20;
const MIN_PRESSES = 5;
const PRIOR = 10;
const ERROR_COST = 5;
const WEAK = 1.1;
const MAX_WEAK = 5;

export const runsFor = (
  results: readonly ResultRecord[],
  lang: string,
  layouts: readonly string[],
): ResultRecord[] =>
  results.filter(
    (r) =>
      r.lang === lang &&
      layouts.includes(r.layout) &&
      (r.mode !== 'code' || lang === 'en') &&
      // Falling words keeps no key statistics.
      r.ref !== 'falling',
  );

export function letterTotals(
  results: readonly ResultRecord[],
  split: (text: string) => string[] | undefined,
  halfLife = Infinity,
): Map<string, KeyStat> {
  const out = new Map<string, KeyStat>();
  results.forEach((r, i) => {
    const w = 0.5 ** (i / halfLife);
    for (const [unit, s] of Object.entries(r.keyStats ?? {})) {
      const text = /^[ぁ-ー]+$/.test(unit) ? kanaToRomaji(unit) : unit;
      const parts = text ? split(text) : undefined;
      if (!parts?.length) continue;
      for (const ch of parts) {
        const t = out.get(ch) ?? { n: 0, e: 0, ms: 0 };
        t.n += s.n * w;
        t.e += s.e * w;
        t.ms += (s.ms * w) / parts.length;
        out.set(ch, t);
      }
    }
  });
  return out;
}

export const pressTotals = (results: readonly ResultRecord[], keys: Keys) =>
  Object.fromEntries(letterTotals(results, (text) => keys.all(text)));

const courseLetters = (course: Course): string[] => course.lessons.at(-1)?.known ?? [];

const DIGITS = '1234567890';
const MARKS = '.,?!:;-\'"()';
const extraKeys = (course: Course): string[] =>
  Array.from(DIGITS + MARKS).filter((ch) => course.keys.map.has(ch));

type Seen = { ch: string } & KeyStat;

function score(group: Seen[]): WeakKey[] {
  if (!group.length) return [];
  const sum = (f: (s: KeyStat) => number) => group.reduce((t, s) => t + f(s), 0);
  const meanRate = sum((s) => s.e) / sum((s) => s.n);
  const meanMs =
    sum((s) => s.ms) /
    Math.max(
      1,
      sum((s) => s.n - s.e),
    );
  return group.map(({ ch, n, e, ms }) => {
    const rate = (e + PRIOR * meanRate) / (n + PRIOR);
    const time = (ms + PRIOR * meanMs) / (n - e + PRIOR);
    const cost = (meanMs ? time / meanMs : 1) + ERROR_COST * rate;
    return {
      ch,
      rate: e / n,
      ms: n > e ? ms / (n - e) : 0,
      score: cost / (1 + ERROR_COST * meanRate),
    };
  });
}

export function weakKeys(course: Course, results: readonly ResultRecord[]): WeakKey[] | undefined {
  const totals = letterTotals(results, (text) => needsOf(text, course.keys), HALF_LIFE);
  const seen = (list: string[]): Seen[] =>
    list.flatMap((ch) => {
      const s = totals.get(ch);
      return s && s.n >= MIN_PRESSES ? [{ ch, ...s }] : [];
    });
  const letters = seen(courseLetters(course));
  if (letters.length < MAX_WEAK) return undefined;
  const extras = seen(extraKeys(course));
  return [...score(letters), ...(extras.length >= 3 ? score(extras) : [])]
    .filter((k) => k.score >= WEAK)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_WEAK);
}

export function chosenKeys(
  course: Course,
  chosen: string,
  results: readonly ResultRecord[],
): WeakKey[] {
  const totals = letterTotals(results, (text) => needsOf(text, course.keys), HALF_LIFE);
  const keys = [...new Set(Array.from(chosen.toLocaleLowerCase(course.profile.lang)))].filter(
    (ch) => course.keys.all(ch) !== undefined,
  );
  return keys.map((ch) => {
    const s = totals.get(ch);
    return {
      ch,
      rate: s?.n ? s.e / s.n : 0,
      ms: s && s.n > s.e ? s.ms / (s.n - s.e) : 0,
      score: 1,
    };
  });
}

function extraItem(ch: string, common: readonly { text: string }[], random: Random): string {
  if (DIGITS.includes(ch)) {
    const len = 1 + Math.floor(random() * 4);
    const digits = Array.from({ length: len }, () => DIGITS[Math.floor(random() * 10)] ?? '1');
    digits[Math.floor(random() * len)] = ch;
    return digits.join('');
  }
  const word = common[Math.floor(random() * Math.min(200, common.length))]?.text ?? '';
  const other = common[Math.floor(random() * Math.min(200, common.length))]?.text ?? '';
  if (ch === '(' || ch === ')') return `(${word})`;
  if (ch === '"' || ch === "'") return `${ch}${word}${ch}`;
  if (ch === '-') return `${word}-${other}`;
  return word + ch;
}

function weighted<T>(list: readonly T[], weight: (item: T) => number, random: Random): T {
  let at = random() * list.reduce((s, x) => s + weight(x), 0);
  for (const x of list) {
    at -= weight(x);
    if (at < 0) return x;
  }
  return list.at(-1) as T;
}

export function practiceText(
  course: Course,
  weak: readonly WeakKey[],
  count: number,
  random: Random = Math.random,
): Word[] {
  const { words, keys } = course;
  const letters = courseLetters(course);
  const common = words.slice(0, 1000);
  const pools = new Map(
    weak.map(({ ch }) => [ch, words.filter((w) => w.needs.includes(ch)).slice(0, 300)]),
  );
  const isWeak = new Set(weak.map((k) => k.ch));
  const extra = new Set(Array.from(DIGITS + MARKS));
  // Words with several weak letters come up more often, short ones too.
  const density = (w: { text: string; needs: string[] }) =>
    w.needs.filter((n) => isWeak.has(n)).length / (w.text.length + 2);
  const make = (): string => {
    const key = weak.length && random() < 0.8 ? weighted(weak, (k) => k.score, random) : undefined;
    if (key && extra.has(key.ch)) return extraItem(key.ch, common, random);
    const pool = key ? (pools.get(key.ch) ?? []) : common;
    if (pool.length && (pool.length >= 8 || random() < 0.5))
      return weighted(pool, key ? density : () => 1, random).text;
    return drill(key ? [key.ch] : [], letters, random);
  };
  const out: string[] = [];
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const w = make();
    // Not the same word again too soon, unless there is little to choose from.
    const recent = out.slice(tries > count * 10 ? -1 : -5);
    if (w && keys.all(w) && !recent.includes(w)) out.push(w);
  }
  return out.map((text) => ({ text }));
}
