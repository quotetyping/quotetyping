import type { Profile, Word } from '../engine/session';
import { segmentWords } from '../engine/text';
import { highlight } from './highlight';

type Random = () => number;

interface Marks {
  end: string[];
  comma: string;
  colon: string[];
  quote: [string, string];
  open?: Record<string, string>;
  noBrackets?: boolean;
  noDigits?: boolean;
}

const LATIN: Marks = {
  end: ['.', '.', '.', '?', '!'],
  comma: ',',
  colon: [':', ';'],
  quote: ['"', '"'],
};
const MARKS: Record<string, Marks> = {
  ar: { end: ['.', '.', '؟', '!'], comma: '،', colon: [':', '؛'], quote: ['«', '»'] },
  fa: { end: ['.', '.', '؟', '!'], comma: '،', colon: [':', '؛'], quote: ['«', '»'] },
  ur: { end: ['۔', '۔', '؟', '!'], comma: '،', colon: [':', '؛'], quote: ['"', '"'] },
  el: { end: ['.', '.', ';', '!'], comma: ',', colon: [':'], quote: ['«', '»'] },
  hi: { end: ['।', '।', '?', '!'], comma: ',', colon: [':'], quote: ['"', '"'] },
  bn: { end: ['।', '।', '?', '!'], comma: ',', colon: [':'], quote: ['"', '"'] },
  es: { ...LATIN, quote: ['«', '»'], open: { '?': '¿', '!': '¡' } },
  fr: { ...LATIN, quote: ['«', '»'] },
  ru: { ...LATIN, quote: ['«', '»'] },
  uk: { ...LATIN, quote: ['«', '»'] },
  de: { ...LATIN, quote: ['„', '“'] },
  pl: { ...LATIN, quote: ['„', '”'] },
  cs: { ...LATIN, quote: ['„', '“'] },
  it: { ...LATIN, quote: ['«', '»'] },
  pt: { ...LATIN, quote: ['“', '”'] },
  nl: { ...LATIN, quote: ['“', '”'] },
  sv: { ...LATIN, quote: ['”', '”'] },
  ro: { ...LATIN, quote: ['„', '”'] },
  hu: { ...LATIN, quote: ['„', '”'] },
  tr: { ...LATIN, quote: ['“', '”'] },
  ka: { ...LATIN, quote: ['„', '“'] },
  eo: { ...LATIN, quote: ['“', '”'] },
  da: { ...LATIN, quote: ['»', '«'] },
  nb: { ...LATIN, quote: ['«', '»'] },
  fi: { ...LATIN, quote: ['”', '”'] },
  sk: { ...LATIN, quote: ['„', '“'] },
  bg: { ...LATIN, quote: ['„', '“'] },
  hr: { ...LATIN, quote: ['„', '”'] },
  sr: { ...LATIN, quote: ['„', '”'] },
  lt: { ...LATIN, quote: ['„', '“'] },
  sl: { ...LATIN, quote: ['„', '“'] },
  ca: { ...LATIN, quote: ['«', '»'] },
  et: { ...LATIN, quote: ['„', '“'] },
  lv: { ...LATIN, quote: ['„', '”'] },
  be: { ...LATIN, quote: ['«', '»'] },
  is: { ...LATIN, quote: ['„', '“'] },
  sq: { ...LATIN, quote: ['„', '“'] },
  mk: { ...LATIN, quote: ['„', '“'] },
  kk: { ...LATIN, quote: ['«', '»'], noDigits: true },
  az: { ...LATIN, quote: ['«', '»'] },
  uz: { ...LATIN, quote: ['“', '”'] },
  // The Armenian question and exclamation marks stand inside a word: only full stops here.
  hy: { end: ['։'], comma: ',', colon: ['՝'], quote: ['«', '»'] },
  af: { ...LATIN, quote: ['“', '”'] },
  mn: { end: ['.', '.', '?'], comma: ',', colon: [':'], quote: ['“', '”'], noBrackets: true },
};

const base = (lang: string) => lang.split('-')[0] ?? lang;

export const supportsPunctuation = (p: Profile) => p.spaced && p.typed === 'text';

const pick = <T>(list: readonly T[], random: Random): T =>
  list[Math.floor(random() * list.length)] as T;

const capitalize = (w: string, lang: string) => {
  const [first = '', ...rest] = Array.from(w);
  return first.toLocaleUpperCase(lang) + rest.join('');
};

function marksFor(lang: string, typable: (s: string) => boolean): Marks {
  const m = MARKS[base(lang)] ?? LATIN;
  const or = (mark: string, plain: string) => (typable(mark) ? mark : plain);
  const quote: [string, string] = typable(m.quote.join('')) ? m.quote : ['"', '"'];
  const open = m.open
    ? Object.fromEntries(Object.entries(m.open).filter(([, mark]) => typable(mark)))
    : undefined;
  return {
    end: m.end.map((e, i) => or(e, LATIN.end[i] ?? '.')),
    comma: or(m.comma, ','),
    colon: m.colon.map((c, i) => or(c, LATIN.colon[i] ?? ':')),
    quote,
    ...(open ? { open } : {}),
    ...(m.noBrackets ? { noBrackets: true } : {}),
  };
}

export function punctuate(
  words: string[],
  lang: string,
  random: Random = Math.random,
  typable: (s: string) => boolean = () => true,
): string[] {
  const m = marksFor(lang, typable);
  const out: string[] = [];
  let start = true;
  let sentence = 0;
  for (let i = 0; i < words.length; i++) {
    let w = words[i] ?? '';
    if (start) {
      w = capitalize(w, lang);
      start = false;
      sentence = out.length;
    }
    const last = i === words.length - 1;
    const r = random();
    if (last || r < 0.1) {
      const end = last ? (m.end[0] ?? '.') : pick(m.end, random);
      w += end;
      const open = m.open?.[end];
      if (open) {
        if (sentence === out.length) w = open + w;
        else out[sentence] = open + (out[sentence] ?? '');
      }
      start = true;
    } else if (r < 0.18) w += m.comma;
    else if (r < 0.2) w += pick(m.colon, random);
    else if (r < 0.23) w = m.quote[0] + w + m.quote[1];
    else if (r < 0.25 && !m.noBrackets) w = `(${w})`;
    out.push(w);
  }
  return out;
}

export function addNumbers(words: string[], random: Random = Math.random): string[] {
  return words.map((w) => (random() < 0.12 ? String(Math.floor(random() * 1000)) : w));
}

export interface WordSource {
  words: readonly string[];
  readings?: readonly string[] | undefined;
}

export function pickFrom(src: WordSource, count: number, random: Random = Math.random): Word[] {
  const out: Word[] = [];
  const n = src.words.length;
  let prev = -1;
  while (out.length < count && n > 0) {
    const i = Math.floor(random() * n);
    if (n > 1 && i === prev) continue;
    prev = i;
    const reading = src.readings?.[i];
    out.push(
      reading && reading !== src.words[i]
        ? { text: src.words[i] ?? '', reading }
        : { text: src.words[i] ?? '' },
    );
  }
  return out;
}

export interface TestWordOptions {
  punct: boolean;
  nums: boolean;
  typable?: (s: string) => boolean;
}

export function testWords(
  src: WordSource,
  count: number,
  profile: Profile,
  opts: TestWordOptions,
  random: Random = Math.random,
): Word[] {
  const words = pickFrom(src, count, random);
  if (!supportsPunctuation(profile) || (!opts.punct && !opts.nums)) return words;
  let texts = words.map((w) => w.text);
  if (opts.nums && !MARKS[base(profile.lang)]?.noDigits) texts = addNumbers(texts, random);
  if (opts.punct) texts = punctuate(texts, profile.lang, random, opts.typable);
  return texts.map((text) => ({ text }));
}

export const CUSTOM_TEXT = 'test.custom';

export function cleanText(text: string, max = 20000): string {
  return text
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Z}]+/gu, ' ')
    .trim()
    .slice(0, max);
}

export function splitText(text: string, profile: Profile): Word[] {
  const clean = cleanText(text);
  if (!clean) return [];
  const parts = profile.spaced ? clean.split(' ') : segmentWords(clean, profile.lang);
  return parts
    .flatMap((w) => (Array.from(w).length > 40 ? (w.match(/.{1,40}/gu) ?? []) : [w]))
    .map((t) => ({ text: t }));
}

export function splitCode(code: string, language = ''): Word[] {
  const out: Word[] = [];
  const source = code.replace(/\t/g, '    ');
  const tokens = highlight(source, language);
  let start = 0;
  for (const line of source.split('\n')) {
    const prev = out[out.length - 1];
    // A blank line: one more line break after the previous word (none at the very start).
    if (prev) prev.br = (prev.br ?? 0) + 1;
    const indent = line.length - line.trimStart().length;
    for (const m of line.trimEnd().slice(indent).matchAll(/[^ ]+/g)) {
      const text = m[0];
      const word: Word = { text };
      if (m.index === 0 && indent) word.indent = indent;
      const at = start + indent + m.index;
      const own = tokens.slice(at, at + text.length);
      if (own.some(Boolean)) word.tokens = own;
      out.push(word);
    }
    start += line.length + 1;
  }
  const last = out[out.length - 1];
  if (last) delete last.br;
  return out;
}
