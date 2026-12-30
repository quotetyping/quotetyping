import type { KeyStat, Sample, Word } from '../engine/session';
import { type BookState, type LangShelf, type Ranges, SHELF, type Shelf } from './books';
import { DECKS, type Deck, type Decks, SEEDS } from './deck';
import { GAMES, type Games, type Score, type Track, mergeGames, noGames } from './games';
import { CUSTOM_TEXT, cleanText } from './generate';
import { type LessonProgress, type LessonResult, PROGRESS } from './lessons';
import { type BestRun, RECORDS, type Records } from './result';
import { DEFAULTS, SETTINGS_VERSION, type Settings, cleanSettings } from './settings';
import type { ResultRecord, Store } from './store';

export interface Backup {
  app: 'quotetyping';
  v: number;
  settings: Settings;
  results: ResultRecord[];
  records: Records;
  lessons: LessonProgress;
  books: Shelf;
  texts: Decks;
  games: Games;
  customText: string;
}

const MODES = ['words', 'time', 'quotes', 'books', 'custom', 'code', 'lesson', 'practice', 'game'];
const TEXT_MAX = 20000;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, max = 1e9): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const int = (v: unknown, max = 1e6): v is number => num(v, max) && Number.isInteger(v);
const time = (v: unknown): v is number => num(v, Date.now() + 864e5);
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const name = (v: unknown, max = 48): v is string =>
  typeof v === 'string' && v.length <= max && /^[\w-]+$/.test(v) && !RESERVED.has(v);
export const MAX_BACKUP = 50_000_000;
const MAX_SAMPLES = 3600;

function entries<T>(
  raw: unknown,
  key: (k: string) => boolean,
  value: (v: unknown) => T | undefined,
): Record<string, T> {
  if (!isObj(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([k, v]): [string, T][] => {
      const ok = key(k) && !RESERVED.has(k) ? value(v) : undefined;
      return ok === undefined ? [] : [[k, ok]];
    }),
  );
}

const cleanStat = (v: unknown): KeyStat | undefined =>
  isObj(v) && num(v['n']) && num(v['e']) && num(v['ms'])
    ? { n: v['n'], e: v['e'], ms: v['ms'] }
    : undefined;

const cleanSample = (v: unknown): Sample[] => {
  if (!Array.isArray(v)) return [];
  const [raw, errors, net] = v as unknown[];
  return num(raw) && num(errors) && num(net) ? [[raw, errors, net]] : [];
};

function cleanResult(v: unknown): ResultRecord[] {
  if (!isObj(v)) return [];
  const { at, accuracy, lang, layout, input, mode, length, ref } = v;
  if (!time(at) || !num(accuracy, 100) || !name(lang, 16) || !int(length)) return [];
  if (!name(layout) || !name(input, 16)) return [];
  if (typeof mode !== 'string' || !MODES.includes(mode)) return [];
  const n = (key: string) => (num(v[key]) ? v[key] : undefined);
  const cpm = n('cpm');
  const seconds = n('seconds');
  if (cpm === undefined || seconds === undefined) return [];
  return [
    {
      at,
      cpm,
      seconds,
      accuracy,
      raw: n('raw') ?? cpm,
      correct: n('correct') ?? 0,
      incorrect: n('incorrect') ?? 0,
      extra: n('extra') ?? 0,
      missed: n('missed') ?? 0,
      keys: n('keys') ?? 0,
      errors: n('errors') ?? 0,
      samples: Array.isArray(v['samples'])
        ? v['samples'].slice(0, MAX_SAMPLES).flatMap(cleanSample)
        : [],
      keyStats: entries(v['keyStats'], (k) => k.length > 0 && k.length <= 16, cleanStat),
      lang,
      layout,
      input,
      mode,
      length,
      ...(typeof ref === 'string' && ref.length <= 100 ? { ref } : {}),
    },
  ];
}

const cleanBest = (v: unknown): BestRun | undefined =>
  isObj(v) && num(v['cpm']) && num(v['accuracy'], 100)
    ? { cpm: v['cpm'], accuracy: v['accuracy'], at: time(v['at']) ? v['at'] : 0 }
    : undefined;
const recordName = (k: string) =>
  k.length <= 80 && /^[\w-]+(:\w+)?\/[a-z0-9]+(\/\d+(\/p?n?)?)?$/.test(k);

const cleanLessons = (v: unknown): LessonProgress =>
  entries(
    v,
    (k) => k.length <= 80 && /^[\w-]+\/[\w-]+$/.test(k),
    (l) => (isObj(l) ? entries<LessonResult>(l, (k) => name(k), cleanBest) : undefined),
  );

export function mergeRanges(list: Ranges): Ranges {
  const out: Ranges = [];
  for (const [a, b] of [...list].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function cleanBook(v: unknown): BookState | undefined {
  if (!isObj(v) || !int(v['index'])) return undefined;
  const done = Array.isArray(v['done']) ? (v['done'] as unknown[]) : [];
  return {
    index: v['index'],
    at: time(v['at']) ? v['at'] : 0,
    done: mergeRanges(
      done.flatMap((r): Ranges => {
        if (!Array.isArray(r)) return [];
        const [a, b] = r as unknown[];
        return int(a) && int(b) && a < b ? [[a, b]] : [];
      }),
    ),
  };
}

const cleanShelf = (v: unknown): Shelf =>
  entries(
    v,
    (k) => name(k, 16),
    (s): LangShelf | undefined =>
      isObj(s) && name(s['current'])
        ? { current: s['current'], books: entries(s['books'], (k) => name(k), cleanBook) }
        : undefined,
  );

const cleanDecks = (v: unknown): Decks =>
  entries(
    v,
    (k) => name(k),
    (d): Deck | undefined =>
      isObj(d) && int(d['seed'], SEEDS) && int(d['n']) && int(d['count']) && d['n'] <= d['count']
        ? { seed: d['seed'], n: d['n'], count: d['count'] }
        : undefined,
  );

const word = (v: unknown): Word[] => {
  const ok = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 100;
  if (!isObj(v) || !ok(v['text'])) return [];
  return [ok(v['reading']) ? { text: v['text'], reading: v['reading'] } : { text: v['text'] }];
};

function cleanTrack(v: unknown): Track | undefined {
  if (!isObj(v) || !Array.isArray(v['words'])) return undefined;
  const words = v['words'].slice(0, 500).flatMap(word);
  if (!words.length) return undefined;
  const g = v['ghost'];
  const times = isObj(g) && Array.isArray(g['times']) ? (g['times'] as unknown[]) : [];
  const ok =
    times.length === words.length &&
    times.every((t, i) => num(t) && t > ((times[i - 1] as number | undefined) ?? 0));
  return ok && isObj(g)
    ? { words, ghost: { times: times as number[], at: time(g['at']) ? g['at'] : 0 } }
    : { words };
}

function cleanGames(v: unknown): Games {
  if (!isObj(v)) return noGames();
  return {
    falling: entries(
      v['falling'],
      (k) => name(k, 16),
      (s): Score | undefined =>
        isObj(s) && int(s['score']) && int(s['words'])
          ? { score: s['score'], words: s['words'], at: time(s['at']) ? s['at'] : 0 }
          : undefined,
    ),
    race: entries(v['race'], (k) => k.length <= 40 && /^[\w-]+\/\w+$/.test(k), cleanTrack),
  };
}

const cleanCustom = (v: unknown) =>
  typeof v === 'string' ? cleanText(v.slice(0, TEXT_MAX)).slice(0, TEXT_MAX) : '';

export function parseBackup(text: string): Backup {
  if (text.length > MAX_BACKUP) throw new Error('backup too big');
  const o: unknown = JSON.parse(text);
  if (!isObj(o)) throw new Error('not a backup');
  if (o['app'] !== 'quotetyping' || !int(o['v']) || o['v'] > SETTINGS_VERSION)
    throw new Error('not a backup');
  return {
    app: 'quotetyping',
    v: SETTINGS_VERSION,
    settings: cleanSettings(o['settings'] ?? DEFAULTS),
    results: Array.isArray(o['results']) ? o['results'].flatMap(cleanResult) : [],
    records: entries(o['records'], recordName, cleanBest),
    lessons: cleanLessons(o['lessons']),
    books: cleanShelf(o['books']),
    texts: cleanDecks(o['texts']),
    games: cleanGames(o['games']),
    customText: cleanCustom(o['customText']),
  };
}

function faster<T extends { cpm: number }>(a: Record<string, T>, b: Record<string, T>) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (!out[k] || v.cpm > out[k].cpm) out[k] = v;
  return out;
}

export function mergeShelf(a: Shelf, b: Shelf): Shelf {
  const out = { ...a };
  for (const [lang, theirs] of Object.entries(b)) {
    const mine = out[lang];
    if (!mine) {
      out[lang] = theirs;
      continue;
    }
    const books = { ...mine.books };
    for (const [id, s] of Object.entries(theirs.books)) {
      const m = books[id];
      const newer = !m || s.at > m.at ? s : m;
      books[id] = { ...newer, done: mergeRanges([...(m?.done ?? []), ...s.done]) };
    }
    const at = (shelf: LangShelf) => shelf.books[shelf.current]?.at ?? 0;
    out[lang] = { current: at(theirs) > at(mine) ? theirs.current : mine.current, books };
  }
  return out;
}

export async function makeBackup(store: Store): Promise<Backup> {
  const results = await store.results();
  return {
    app: 'quotetyping',
    v: SETTINGS_VERSION,
    settings: store.settings(),
    // Database ids mean nothing in another browser.
    results: results.map((r) => {
      const copy = { ...r };
      delete copy.id;
      return copy;
    }),
    records: (await store.get<Records>(RECORDS)) ?? {},
    lessons: (await store.get<LessonProgress>(PROGRESS)) ?? {},
    books: (await store.get<Shelf>(SHELF)) ?? {},
    texts: (await store.get<Decks>(DECKS)) ?? {},
    games: { ...noGames(), ...(await store.get<Games>(GAMES)) },
    customText: (await store.get<string>(CUSTOM_TEXT)) ?? '',
  };
}

export async function restoreBackup(store: Store, b: Backup): Promise<number> {
  const known = new Set((await store.results()).map((r) => r.at));
  const fresh = b.results.filter((r) => !known.has(r.at) && known.add(r.at));
  await store.addResults(fresh);
  await store.set(RECORDS, faster((await store.get<Records>(RECORDS)) ?? {}, b.records));
  const lessons = { ...(await store.get<LessonProgress>(PROGRESS)) };
  for (const [course, passed] of Object.entries(b.lessons))
    lessons[course] = faster(lessons[course] ?? {}, passed);
  await store.set(PROGRESS, lessons);
  await store.set(SHELF, mergeShelf((await store.get<Shelf>(SHELF)) ?? {}, b.books));
  await store.set(DECKS, { ...b.texts, ...(await store.get<Decks>(DECKS)) });
  const games = { ...noGames(), ...(await store.get<Games>(GAMES)) };
  await store.set(GAMES, mergeGames(games, b.games));
  // Keep the user's own text if there is one.
  if (b.customText && !(await store.get<string>(CUSTOM_TEXT)))
    await store.set(CUSTOM_TEXT, b.customText);
  store.saveSettings(b.settings);
  return fresh.length;
}
