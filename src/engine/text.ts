const segmenters = new Map<string, Intl.Segmenter>();

function segmenter(lang: string, granularity: 'grapheme' | 'word'): Intl.Segmenter {
  const key = `${lang}|${granularity}`;
  let seg = segmenters.get(key);
  if (!seg) {
    seg = new Intl.Segmenter(lang, { granularity });
    segmenters.set(key, seg);
  }
  return seg;
}

export function graphemes(text: string, lang = 'en'): string[] {
  return Array.from(segmenter(lang, 'grapheme').segment(text.normalize('NFC')), (s) => s.segment);
}

export function segmentWords(text: string, lang: string): string[] {
  return Array.from(segmenter(lang, 'word').segment(text.normalize('NFC')))
    .filter((s) => s.segment.trim() !== '')
    .map((s) => s.segment);
}

export const nfd = (s: string): string => s.normalize('NFD');

export const codePoints = (s: string): number => Array.from(s).length;

const OPTIONAL_MARKS = /[\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;

export type Fold = (s: string) => string;

const CHO = 0x1100;
const COMPAT_CONSONANTS = [
  [0],
  [1],
  [0, 9],
  [2],
  [2, 12],
  [2, 18],
  [3],
  [4],
  [5],
  [5, 0],
  [5, 6],
  [5, 7],
  [5, 9],
  [5, 16],
  [5, 17],
  [5, 18],
  [6],
  [7],
  [8],
  [7, 9],
  [9],
  [10],
  [11],
  [12],
  [13],
  [14],
  [15],
  [16],
  [17],
  [18],
];
const FINALS = [
  0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 25, 26, 27, 28, 29,
];
const COMPOUND_VOWELS: Record<number, number[]> = {
  0x116a: [0x1169, 0x1161],
  0x116b: [0x1169, 0x1162],
  0x116c: [0x1169, 0x1175],
  0x116f: [0x116e, 0x1165],
  0x1170: [0x116e, 0x1166],
  0x1171: [0x116e, 0x1175],
  0x1174: [0x1173, 0x1175],
};

function hangulUnit(cp: number): number[] {
  if (cp >= 0x3131 && cp <= 0x314e)
    return (COMPAT_CONSONANTS[cp - 0x3131] ?? []).map((i) => CHO + i);
  if (cp >= 0x314f && cp <= 0x3163) cp = cp - 0x314f + 0x1161;
  if (cp >= 0x11a8 && cp <= 0x11c2) {
    return (COMPAT_CONSONANTS[FINALS[cp - 0x11a8] ?? 0] ?? []).map((i) => CHO + i);
  }
  return COMPOUND_VOWELS[cp] ?? [cp];
}

function foldHangul(s: string): string {
  let out = '';
  for (const ch of s) out += String.fromCodePoint(...hangulUnit(ch.codePointAt(0) ?? 0));
  return out;
}

export const folds = {
  none: (s) => s,
  marks: (s) => s.replace(OPTIONAL_MARKS, ''),
  kana: (s) => {
    let out = '';
    for (const ch of s) {
      const c = ch.codePointAt(0) ?? 0;
      out += c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
    }
    return out;
  },
  hangul: foldHangul,
} satisfies Record<string, Fold>;
