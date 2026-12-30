import { type Finger, type KeyPos, type Layout, fingerFor } from '../data/types';
import { type InputMode, profileFor } from '../engine/profiles';
import { kanaToRomaji } from '../engine/romaji';
import type { Profile, Word } from '../engine/session';
import { type WordSource, punctuate, splitText, supportsPunctuation } from './generate';
import { Keys, canEndSyllable, isJamoVowel, syllable } from './keys';

type Random = () => number;

export type LessonKind =
  'keys' | 'review' | 'caps' | 'digits' | 'punct' | 'symbols' | 'words' | 'text';
export type LessonGroup =
  'home' | 'top' | 'bottom' | 'numbers' | 'shift' | 'altgr' | 'accents' | 'more';

export interface Lesson {
  id: string;
  kind: LessonKind;
  group: LessonGroup;
  fresh: string[];
  known: string[];
}

export interface Course {
  lessons: Lesson[];
  keys: Keys;
  profile: Profile;
  words: CourseWord[];
}

interface CourseWord {
  text: string;
  needs: string[];
}

export const PASS_ACCURACY = 95;

const ROWS: [LessonGroup, KeyPos[][]][] = [
  [
    'home',
    [
      ['C04', 'C07'],
      ['C03', 'C08'],
      ['C02', 'C09'],
      ['C01', 'C10'],
      ['C05', 'C06'],
      ['C11', 'C12'],
    ],
  ],
  [
    'top',
    [
      ['D04', 'D07'],
      ['D03', 'D08'],
      ['D02', 'D09'],
      ['D01', 'D10'],
      ['D05', 'D06'],
      ['D11', 'D12', 'D13'],
    ],
  ],
  [
    'bottom',
    [['B04', 'B07'], ['B03', 'B08'], ['B02', 'B09'], ['B01', 'B10'], ['B05', 'B06'], ['B00']],
  ],
  [
    'numbers',
    [
      ['E04', 'E07'],
      ['E03', 'E08'],
      ['E02', 'E09'],
      ['E01', 'E10'],
      ['E05', 'E06'],
      ['E11', 'E12', 'E00'],
    ],
  ],
];

const isLetter = (ch: string) => /^[\p{L}\p{M}]$/u.test(ch);
const isMark = (ch: string) => /^\p{M}$/u.test(ch);
const isLower = (ch: string) => ch.toLowerCase() === ch;
const takesMark = (ch: string) =>
  /^\p{Script=Arabic}$|^\p{Script=Hebrew}$|^[aeiouyăâêôơưक-हক-হก-ฮ]$/u.test(ch);

const isSign = (ch: string) => ch === "'" || isMark(ch);
const takes = (ch: string, sign: string) => (sign === "'" ? /^[og]$/.test(ch) : takesMark(ch));
const APOSTROPHE_SHARE = 0.05;

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

const onLatinKeys = (lang: string) => /^(ja|zh)(-|$)/.test(lang);

export const courseLayout = (lang: string, layout: string): string =>
  onLatinKeys(lang) && !/^(en|ja)-/.test(layout) ? 'en-windows' : layout;

export function needsOf(text: string, keys: Keys): string[] | undefined {
  const needs = new Set<string>();
  for (const ch of text) {
    const seq = keys.usesDead(ch) ? [ch] : keys.sequence(ch);
    if (!seq) return undefined;
    for (const k of seq) needs.add(k);
  }
  return [...needs];
}

function courseWords(lang: string, src: WordSource, keys: Keys): CourseWord[] {
  const seen = new Set<string>();
  const out: CourseWord[] = [];
  src.words.forEach((word, i) => {
    let text: string | undefined = word.normalize('NFC');
    if (/^ja/.test(lang)) text = kanaToRomaji(src.readings?.[i] ?? word);
    else if (/^zh/.test(lang)) text = src.readings?.[i] ?? word;
    if (!text || seen.has(text)) return;
    const needs = needsOf(text, keys);
    if (!needs) return;
    seen.add(text);
    out.push({ text, needs });
  });
  return out;
}

export function buildCourse(
  lang: string,
  input: InputMode,
  layout: Layout,
  src: WordSource,
): Course {
  const latin = onLatinKeys(lang);
  const keys = new Keys(layout, input === 'xsystem');
  const profile = latin ? profileFor('en') : profileFor(lang, input);
  const words = courseWords(lang, src, keys);
  const uses = new Map<string, number>();
  for (const w of words) for (const n of w.needs) uses.set(n, (uses.get(n) ?? 0) + 1);
  const used = (ch: string) => uses.get(ch) ?? 0;

  const taught = (ch: string) =>
    isLetter(ch) || (ch === "'" && used(ch) > words.length * APOSTROPHE_SHARE);

  const lessons: Lesson[] = [];
  const known: string[] = [];
  const add = (id: string, kind: LessonKind, group: LessonGroup, fresh: string[]) => {
    if (kind === 'keys') known.push(...fresh);
    lessons.push({ id, kind, group, fresh, known: [...known] });
  };

  for (const [group, pairs] of ROWS) {
    const before = lessons.length;
    pairs.forEach((pair, i) => {
      const fresh = pair
        .map((pos) => layout.keys[pos]?.[0] ?? '')
        .filter(
          (ch) =>
            taught(ch) && (/^[a-z]$/.test(ch) || used(ch) || !words.length) && !known.includes(ch),
        );
      if (fresh.length) add(`${group}-${i + 1}`, 'keys', group, [...new Set(fresh)]);
    });
    if (lessons.length - before > 1) add(`${group}-review`, 'review', group, []);
  }

  // Letters that need Shift, AltGr or a dead key, the most common first.
  const common = (list: string[], min: number) =>
    [...new Set(list)]
      .filter((ch) => isLetter(ch) && isLower(ch) && !known.includes(ch) && used(ch) >= min)
      .sort((a, b) => used(b) - used(a));
  const hits = [...keys.map];
  const groups: [LessonGroup, string[]][] = [
    ['shift', hits.filter(([, h]) => h.shift && !h.altgr).map(([ch]) => ch)],
    ['altgr', hits.filter(([, h]) => h.altgr).map(([ch]) => ch)],
    ['accents', [...uses.keys()].filter((ch) => keys.usesDead(ch))],
  ];
  for (const [group, list] of groups)
    chunk(common(list, group === 'accents' ? 3 : 1), 4).forEach((fresh, i) =>
      add(`${group}-${i + 1}`, 'keys', group, fresh),
    );

  if (!latin && known.some((ch) => !isLower(ch.toUpperCase()) && keys.map.has(ch.toUpperCase())))
    add('caps', 'caps', 'more', []);
  const typable = (list: string) => Array.from(list).filter((ch) => keys.map.has(ch));
  const digits = typable('1234567890');
  if (digits.length === 10)
    chunk(digits, 5).forEach((fresh, i) => add(`digits-${i + 1}`, 'digits', 'more', fresh));
  if (supportsPunctuation(profile)) {
    const marks = typable('.,?!:;-\'"()');
    // Languages with their own marks (Arabic ، ؟, Hindi ।) show those instead.
    const own = typable('،؟؛।۔«»');
    add('punct', 'punct', 'more', [...own, ...marks]);
  }
  const symbols = typable('@#$%&*+=/_<>[]{}');
  if (symbols.length >= 4) add('symbols', 'symbols', 'more', symbols);
  add('words', 'words', 'more', []);
  if (!latin && words.length) add('text', 'text', 'more', []);
  return { lessons, keys, profile, words };
}

const pick = <T>(list: readonly T[], random: Random): T =>
  list[Math.floor(random() * list.length)] as T;

export function drill(fresh: string[], known: string[], random: Random): string {
  const letter = (ok: (ch: string) => boolean) => {
    const f = fresh.filter(ok);
    const k = known.filter(ok);
    if (!k.length) return '';
    return f.length && random() < 0.5 ? pick(f, random) : pick(k, random);
  };
  if (known.some(isJamoVowel)) {
    let out = '';
    for (let n = 1 + Math.floor(random() * 3); n > 0; n--) {
      const lead = letter((ch) => !isJamoVowel(ch));
      const tail = random() < 0.3 ? letter((ch) => canEndSyllable(ch) && !isJamoVowel(ch)) : '';
      out += syllable(lead, letter(isJamoVowel), tail);
    }
    return out;
  }
  const length = 2 + Math.floor(random() * 4);
  let out = '';
  for (let n = 0; n < length; n++) {
    // Never the same letter three times in a row.
    const [a, b] = Array.from(out).slice(-2);
    let ch = letter((c) => !(a === b && c === a)) || letter(() => true);
    if (isSign(ch)) {
      // A sign needs a letter to sit on, and only one sign per letter.
      const sign = ch;
      if (!takes(Array.from(out).at(-1) ?? '', sign)) out += letter((c) => takes(c, sign));
      if (!takes(Array.from(out).at(-1) ?? '', sign)) ch = letter((c) => !isSign(c));
    }
    out += ch;
  }
  return out.normalize('NFC');
}

const capital = (w: string, lang: string) => {
  const [first = '', ...rest] = Array.from(w);
  return first.toLocaleUpperCase(lang) + rest.join('');
};

export function exercise(
  course: Course,
  lesson: Lesson,
  count: number,
  sentences: readonly string[] = [],
  shuffle = false,
  random: Random = Math.random,
): Word[] {
  const { keys, profile } = course;
  const learned = new Set(lesson.known);
  // Capitals (German nouns) come with the capitals lesson, after all letters.
  const knows = (n: string) =>
    learned.has(n) || (lesson.group === 'more' && learned.has(n.toLowerCase()));
  const pool = course.words.filter((w) => w.needs.every(knows)).map((w) => w.text);
  const enough = pool.length >= 10;
  const common = pool.slice(0, 1000);
  const word = () => (enough ? pick(common, random) : drill([], lesson.known, random));
  const typable = (w: string) => keys.all(w) !== undefined;
  const repeat = (make: () => string, ok: (w: string) => boolean = typable): string[] => {
    const out: string[] = [];
    for (let tries = 0; out.length < count && tries < count * 20; tries++) {
      const w = make();
      if (w && ok(w) && (w !== out.at(-1) || tries > count * 10)) out.push(w);
    }
    return out;
  };

  let texts: string[];
  switch (lesson.kind) {
    case 'keys': {
      const freshSet = new Set(lesson.fresh);
      const withFresh = course.words
        .filter((w) => w.needs.some((n) => freshSet.has(n)) && w.needs.every(knows))
        .map((w) => w.text)
        .slice(0, 300);
      // First only the new letters (vowel signs need older letters to sit on), then a mix.
      const alone = lesson.fresh.every((ch) => !isMark(ch));
      const first = Math.ceil(count / 4);
      let n = 0;
      texts = repeat(
        () => {
          const intro = n++ < first;
          if (intro)
            return drill(lesson.fresh, alone ? introLetters(lesson) : lesson.known, random);
          if (withFresh.length >= 8 && random() < 0.6) return pick(withFresh, random);
          return drill(lesson.fresh, lesson.known, random);
        },
        (w) => needsOf(w, keys)?.every(knows) ?? false,
      );
      if (shuffle)
        texts = texts
          .map((w) => [random(), w] as const)
          .sort((a, b) => a[0] - b[0])
          .map(([, w]) => w);
      break;
    }
    case 'review':
    case 'words':
      texts = repeat(word);
      break;
    case 'caps':
      texts = repeat(() => (random() < 0.8 ? capital(word(), profile.lang) : word()));
      break;
    case 'digits': {
      const all = lesson.fresh.includes('1') ? lesson.fresh : [...lesson.fresh, ...'12345'];
      texts = repeat(() =>
        Array.from({ length: 1 + Math.floor(random() * 4) }, () =>
          random() < 0.6 ? pick(lesson.fresh, random) : pick(all, random),
        ).join(''),
      );
      break;
    }
    case 'punct':
      // Short phrases, so there are more marks than in running text.
      texts = [];
      while (texts.length < count) {
        const size = Math.min(count - texts.length, 2 + Math.floor(random() * 4));
        const phrase = Array.from({ length: size }, word);
        const marked = punctuate(phrase, profile.lang, random, typable);
        texts.push(...marked.map((w, i) => (typable(w) ? w : (phrase[i] ?? w))));
      }
      break;
    case 'symbols':
      texts = repeat(() => {
        const s = pick(lesson.fresh, random);
        const r = random();
        if (r < 0.4) return s + word();
        if (r < 0.7) return word() + s;
        return `${word()}${s}${word()}`;
      });
      break;
    case 'text': {
      const out: Word[] = [];
      for (let tries = 0; out.length < count && sentences.length && tries < 50; tries++)
        out.push(...splitText(pick(sentences, random), profile));
      return out.length ? out : repeat(word).map((text) => ({ text }));
    }
  }
  if (profile.transform) texts = texts.map(withoutX);
  return texts.map((text) => ({ text }));
}

function introLetters(lesson: Lesson): string[] {
  const { fresh, known } = lesson;
  if (!known.some(isJamoVowel))
    return fresh.length > 1 ? fresh : [...fresh, ...known.filter((c) => !isMark(c)).slice(0, 2)];
  const vowel = fresh.some(isJamoVowel);
  const consonant = fresh.some((ch) => !isJamoVowel(ch));
  return vowel && consonant ? fresh : known;
}

const withoutX = (w: string) => w.replace(/([cghjsu])x+/g, '$1');

export function fingerOf(course: Course, ch: string): Finger | undefined {
  const last = course.keys.sequence(ch)?.at(-1);
  const hit = last === undefined ? undefined : course.keys.map.get(last);
  return hit && fingerFor(hit.pos);
}

export const showLetter = (ch: string) => (isMark(ch) ? `◌${ch}` : ch);

export interface LessonResult {
  accuracy: number;
  cpm: number;
  at: number;
}
export type LessonProgress = Record<string, Record<string, LessonResult>>;
export const PROGRESS = 'lessons';

export const currentLesson = (course: Course, passed: Record<string, LessonResult>): number => {
  const i = course.lessons.findIndex((l) => !passed[l.id]);
  return i < 0 ? course.lessons.length - 1 : i;
};
