export type KeyPos = string;

export type KeyLevels = [string, string, string, string];

export interface Layout {
  id: string;
  lang: string;
  name: string;
  platform: 'windows' | 'macos' | 'linux';
  keys: Record<KeyPos, KeyLevels>;
  format?: string[];
  dead: Record<string, Record<string, string>>;
}

export type Finger = 'lp' | 'lr' | 'lm' | 'li' | 'ri' | 'rm' | 'rr' | 'rp' | 'th';

export function fingerFor(pos: KeyPos): Finger {
  const row = pos[0];
  const col = Number(pos.slice(1));
  if (row === 'A') return 'th';
  // Column at which each finger starts, left to right, per row.
  const starts: Record<string, number[]> = {
    E: [0, 2, 3, 4, 6, 8, 9, 10],
    D: [0, 2, 3, 4, 6, 8, 9, 10],
    C: [0, 2, 3, 4, 6, 8, 9, 10],
    B: [-1, 2, 3, 4, 6, 8, 9, 10],
  };
  const order: Finger[] = ['lp', 'lr', 'lm', 'li', 'ri', 'rm', 'rr', 'rp'];
  const s = starts[row ?? ''] ?? [];
  let f = 0;
  for (let i = 0; i < s.length; i++) if (col >= (s[i] ?? 0)) f = i;
  return order[f] ?? 'rp';
}

export interface LanguageIndex {
  lang: string;
  name: string;
  native: string;
  dir: 'ltr' | 'rtl';
  layouts: string[];
  words: { tier: WordTier; file: string; count: number }[];
  lists?: string[];
  texts?: { count: number };
  books?: { file: string; count: number };
}

export type WordTier = 200 | 1000 | 4000 | 5000 | 20000;

export interface WordList {
  lang: string;
  tier: WordTier;
  words: string[];
  readings?: string[];
}

export interface Text {
  text: string;
}

export const TEXT_CHUNK = 250;

export interface TextChunk {
  lang: string;
  start: number;
  texts: Text[];
}

export interface Book {
  id: string;
  title: string;
  author: string;
  translator?: string;
  year: number;
  passages: number;
}

export const BOOK_CHUNK = 100;

export interface BookList {
  lang: string;
  books: Book[];
}

export interface BookChunk {
  id: string;
  start: number;
  passages: string[];
}
