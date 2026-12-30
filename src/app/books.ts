export const SHELF = 'books';

export type Ranges = [from: number, to: number][];

export interface BookState {
  index: number;
  at: number;
  done: Ranges;
}

export interface LangShelf {
  current: string;
  books: Record<string, BookState>;
}

export type Shelf = Record<string, LangShelf>;

export function addPassage(done: Ranges, i: number): Ranges {
  const out: Ranges = [];
  let from = i;
  let to = i + 1;
  for (const [a, b] of done) {
    if (b < from || a > to) out.push([a, b]);
    else {
      from = Math.min(from, a);
      to = Math.max(to, b);
    }
  }
  out.push([from, to]);
  return out.sort((x, y) => x[0] - y[0]);
}

export const typedCount = (done: Ranges, total: number): number =>
  done.reduce((n, [a, b]) => n + Math.max(0, Math.min(b, total) - a), 0);

export const clampPassage = (i: number, total: number): number =>
  Number.isFinite(i) ? Math.min(Math.max(0, Math.trunc(i)), Math.max(0, total - 1)) : 0;

const stateOf = (shelf: Shelf, lang: string, book: string): BookState =>
  shelf[lang]?.books[book] ?? { index: 0, at: 0, done: [] };

function put(shelf: Shelf, lang: string, book: string, state: BookState): Shelf {
  return { ...shelf, [lang]: { current: book, books: { ...shelf[lang]?.books, [book]: state } } };
}

export function openBook(
  shelf: Shelf,
  lang: string,
  book: string,
  index?: number,
  now = Date.now(),
): Shelf {
  const state = stateOf(shelf, lang, book);
  return put(shelf, lang, book, { ...state, index: index ?? state.index, at: now });
}

export function finishPassage(
  shelf: Shelf,
  lang: string,
  book: string,
  index: number,
  total: number,
  now = Date.now(),
): Shelf {
  const { done } = stateOf(shelf, lang, book);
  return put(shelf, lang, book, {
    index: (index + 1) % total,
    at: now,
    done: addPassage(done, index),
  });
}

export const isStarted = (s: BookState | undefined): s is BookState =>
  !!s && (s.index > 0 || s.done.length > 0);
