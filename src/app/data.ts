import {
  BOOK_CHUNK,
  type BookChunk,
  type BookList,
  type LanguageIndex,
  type Layout,
  TEXT_CHUNK,
  type TextChunk,
  type WordList,
  type WordTier,
} from '../data/types';
import { withJamo } from './keys';

const cache = new Map<string, Promise<unknown>>();

function get<T>(path: string): Promise<T> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(`/data/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
      return r.json();
    });
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return p as Promise<T>;
}

export const loadIndex = (lang: string) => get<LanguageIndex>(`${lang}/index.json`);
export const loadLayout = async (id: string): Promise<Layout> => {
  const layout = await get<Layout>(`layouts/${id}.json`);
  return layout.lang === 'ko' ? withJamo(layout) : layout;
};
export const loadWords = (lang: string, tier: WordTier) =>
  get<WordList>(`${lang}/words-${tier}.json`);
export async function loadWordList(
  lang: string,
  id: string,
): Promise<Pick<WordList, 'words' | 'readings'>> {
  if (id === '200') return loadWords(lang, 200);
  if (id === '5000') return { words: (await loadWords(lang, 5000)).words.slice(0, 5000) };
  return id ? get<WordList>(`${lang}/list-${id}.json`) : loadWords(lang, 1000);
}
export const loadCode = (language: string) =>
  get<{ language: string; snippets: string[] }>(`code/${language}.json`);
export const loadBooks = (lang: string) => get<BookList>(`${lang}/books.json`);

const loadTexts = (lang: string, n: number) => get<TextChunk>(`${lang}/texts/${n}.json`);

export async function loadText(lang: string, index: number): Promise<string> {
  const chunk = await loadTexts(lang, Math.floor(index / TEXT_CHUNK));
  const text = chunk.texts[index - chunk.start]?.text;
  if (text === undefined) throw new Error(`${lang}: no text ${index}`);
  return text;
}

export async function someTexts(lang: string, random = Math.random): Promise<string[]> {
  const count = (await loadIndex(lang)).texts?.count ?? 0;
  if (!count) return [];
  const chunk = await loadTexts(lang, Math.floor(random() * Math.ceil(count / TEXT_CHUNK)));
  return chunk.texts.map((t) => t.text);
}

export async function loadPassage(lang: string, book: string, index: number): Promise<string> {
  const n = Math.floor(index / BOOK_CHUNK);
  const chunk = await get<BookChunk>(`${lang}/books/${book}/${n}.json`);
  const text = chunk.passages[index - chunk.start];
  if (text === undefined) throw new Error(`${book}: no passage ${index}`);
  return text;
}

export function pickWords(list: readonly string[], count: number, random = Math.random): string[] {
  const out: string[] = [];
  while (out.length < count && list.length > 0) {
    const w = list[Math.floor(random() * list.length)] ?? '';
    if (list.length > 1 && w === out[out.length - 1]) continue;
    out.push(w);
  }
  return out;
}

export interface LanguageEntry {
  lang: string;
  name: string;
  native: string;
}
export interface LayoutEntry {
  id: string;
  lang: string;
  name: string;
  platform: string;
}
export const loadLanguages = () => get<LanguageEntry[]>('languages.json');
export const loadLayoutList = () => get<LayoutEntry[]>('layouts/index.json');
