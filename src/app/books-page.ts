import type { Book } from '../data/types';
import { translator } from '../i18n';
import {
  type LangShelf,
  SHELF,
  type Shelf,
  clampPassage,
  isStarted,
  openBook,
  typedCount,
} from './books';
import { loadBooks, loadIndex, loadPassage } from './data';
import { resolvePractice } from './practice';
import type { Settings } from './settings';
import type { Store } from './store';

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) =>
  root.querySelector(sel) as T;

const el = (tag: string, className: string, text = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};

export function cover(book: Book, lang: string): HTMLElement {
  const c = el('span', 'cover');
  let hash = 0;
  for (const ch of book.id) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) % 360;
  c.style.setProperty('--hue', String(hash));
  const title = el('span', 'cover-title', book.title);
  title.lang = lang;
  title.dir = 'auto';
  c.append(title, el('span', 'cover-author', book.author));
  return c;
}

export class BooksPage {
  private readonly root: HTMLElement;
  private readonly store: Store;
  private readonly locale: string;
  private readonly t: ReturnType<typeof translator>;
  private readonly input: HTMLInputElement;
  private settings: Settings;
  private lang = 'en';
  private books: Book[] = [];
  private shelf: LangShelf | undefined;
  private book: Book | undefined;
  private generation = 0;
  private previews = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    this.root = root;
    this.store = store;
    this.locale = locale;
    this.t = translator(locale);
    this.settings = store.settings();
    this.input = $<HTMLInputElement>(root, '#jump');
    root.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset['act'];
      if (act === 'list') {
        history.pushState(null, '', location.pathname);
        this.route();
      } else if ((act === 'prev' || act === 'next') && this.book) {
        const at = this.chosen(this.book) + (act === 'next' ? 1 : -1);
        this.input.value = String(clampPassage(at, this.book.passages) + 1);
        void this.preview();
      } else if (act === 'english') {
        store.saveSettings({ lang: 'en', layout: '', input: 'native' });
      }
    });
    this.input.addEventListener('input', () => void this.preview());
    $(root, '#book-form').addEventListener('submit', (e) => {
      e.preventDefault();
      void this.type();
    });
    addEventListener('hashchange', () => this.route());
    addEventListener('popstate', () => this.route());
    // Back through the browser cache: the progress has changed.
    addEventListener('pageshow', (e) => {
      if (e.persisted) void this.load();
    });
    store.onSettings((s) => {
      const prev = this.settings;
      this.settings = s;
      if (prev.lang === s.lang) return;
      if (location.hash) history.replaceState(null, '', location.pathname);
      void this.load();
    });
  }

  async load(): Promise<void> {
    const gen = ++this.generation;
    try {
      const { lang } = await resolvePractice(this.settings);
      const index = await loadIndex(lang);
      const books = index.books ? (await loadBooks(lang)).books : [];
      // Without storage (private mode) there is no progress to show.
      const shelf = await this.store.get<Shelf>(SHELF).catch(() => undefined);
      if (gen !== this.generation) return;
      this.lang = lang;
      this.books = books;
      this.shelf = shelf?.[lang];
      this.note(books.length ? '' : this.t('books.none'), !books.length);
    } catch {
      if (gen !== this.generation) return;
      this.books = [];
      this.note(this.t('test.loadError'));
    }
    this.route();
    this.root.dataset['ready'] = '1';
  }

  private note(text: string, english = false): void {
    const el = $(this.root, '#books-note');
    $(el, 'span').textContent = text;
    $(el, '[data-act="english"]').hidden = !english;
    el.hidden = !text;
  }

  private route(): void {
    const id = location.hash.slice(1);
    this.book = this.books.find((b) => b.id === id);
    $(this.root, '#shelf').hidden = !!this.book;
    $(this.root, '#open-book').hidden = !this.book;
    if (this.book) {
      this.renderBook(this.book);
      scrollTo(0, 0);
    } else this.renderList();
  }

  private typed(book: Book): number {
    return typedCount(this.shelf?.books[book.id]?.done ?? [], book.passages);
  }

  private renderList(): void {
    const state = (b: Book) => this.shelf?.books[b.id];
    const started = this.books
      .filter((b) => isStarted(state(b)))
      .sort((a, b) => (state(b)?.at ?? 0) - (state(a)?.at ?? 0));
    const rest = this.books.filter((b) => !started.includes(b));
    $(this.root, '#book-list').replaceChildren(
      ...this.section(this.t('books.started'), started, true),
      ...this.section(this.t(started.length ? 'books.more' : 'books.all'), rest, false),
    );
  }

  private section(title: string, books: Book[], started: boolean): HTMLElement[] {
    if (!books.length) return [];
    const cards = el('div', started ? 'cards started' : 'cards shelf');
    cards.append(...books.map((b) => (started ? this.started(b) : this.card(b))));
    return [el('h2', 'set-title', title), cards];
  }

  private bar(book: Book, done: number): HTMLElement {
    const bar = el('div', 'bar');
    const fill = document.createElement('i');
    fill.style.transform = `scaleX(${done / book.passages})`;
    bar.append(fill);
    return bar;
  }

  private card(book: Book): HTMLElement {
    const a = el('a', 'card book') as HTMLAnchorElement;
    a.href = `#${book.id}`;
    a.title = `${book.title}, ${book.author}, ${book.year}`;
    a.append(
      cover(book, this.lang),
      el('small', '', this.t('books.passages', { count: book.passages })),
    );
    return a;
  }

  private started(book: Book): HTMLElement {
    const a = el('a', 'card book') as HTMLAnchorElement;
    a.href = `#${book.id}`;
    const done = this.typed(book);
    a.classList.toggle('done', done === book.passages);
    const title = el('strong', '', book.title);
    title.lang = this.lang;
    title.dir = 'auto';
    const about = el('span', 'about');
    about.append(
      title,
      el('small', '', book.author),
      this.bar(book, done),
      el('small', '', this.t('books.typed', { done, total: book.passages })),
      el('span', 'btn pri', this.t('books.started')),
    );
    a.append(cover(book, this.lang), about);
    return a;
  }

  private renderBook(book: Book): void {
    const title = $(this.root, '#book-title');
    title.lang = this.lang;
    title.dir = 'auto';
    title.textContent = book.title;
    $(this.root, '#book-by').textContent = `${book.author}, ${book.year}`;
    $(this.root, '#book-cover').replaceChildren(cover(book, this.lang));
    const done = this.typed(book);
    $(this.root, '#book-progress').textContent = this.t('books.typed', {
      done,
      total: book.passages,
    });
    $(this.root, '#open-book .bar i').style.transform = `scaleX(${done / book.passages})`;
    const at = clampPassage(this.shelf?.books[book.id]?.index ?? 0, book.passages);
    this.input.max = String(book.passages);
    this.input.value = String(at + 1);
    $(this.root, '#jump-total').textContent = this.t('books.of', { total: book.passages });
    void this.preview();
  }

  private chosen(book: Book): number {
    return clampPassage(this.input.valueAsNumber - 1, book.passages);
  }

  private async preview(): Promise<void> {
    const book = this.book;
    if (!book) return;
    const run = ++this.previews;
    const text = await loadPassage(this.lang, book.id, this.chosen(book)).catch(() =>
      this.t('test.loadError'),
    );
    if (run !== this.previews) return;
    const quote = $(this.root, '#book-preview');
    quote.lang = this.lang;
    quote.dir = 'auto';
    quote.textContent = text;
    $(this.root, '#preview-at').textContent = this.t('books.passage', {
      n: this.chosen(book) + 1,
      total: book.passages,
    });
  }

  private async type(): Promise<void> {
    const book = this.book;
    if (!book) return;
    const index = this.chosen(book);
    try {
      const shelf = (await this.store.get<Shelf>(SHELF)) ?? {};
      await this.store.set(SHELF, openBook(shelf, this.lang, book.id, index));
    } catch {
      // No storage: the test opens the first book.
    }
    this.store.saveSettings({ mode: 'books' });
    location.href = `/${this.locale}/`;
  }
}
