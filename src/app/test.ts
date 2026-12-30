import type { Book } from '../data/types';
import { profileFor } from '../engine/profiles';
import type { Options, Result, Session, Word } from '../engine/session';
import { type MessageKey } from '../i18n';
import {
  loadBooks,
  loadCode,
  loadIndex,
  loadLayout,
  loadPassage,
  loadText,
  loadWordList,
} from './data';
import { DECKS, type Decks, draw } from './deck';
import { SHELF, type Shelf, clampPassage, finishPassage, openBook } from './books';
import {
  CUSTOM_TEXT,
  cleanText,
  splitCode,
  splitText,
  supportsPunctuation,
  testWords,
} from './generate';
import { CODE_LANGUAGES, codeName, type CodeLanguage } from '../data/code-languages';
import { TEXT_CHUNK } from '../data/types';
import { checkRecord, recordKey } from './result';
import { resolvePractice } from './practice';
import { $, Runner } from './runner';
import type { Settings } from './settings';
import type { ResultRecord, Store } from './store';

type Mode = Settings['mode'];
const MODES: Mode[] = ['words', 'time', 'quotes', 'books', 'custom', 'code'];
const LENGTHS: Partial<Record<Mode, number[]>> = {
  words: [10, 25, 50, 100],
  time: [15, 30, 60, 120],
};
const CHUNK = 60;

interface Place {
  book: Book;
  index: number;
}

interface Loaded {
  words: Word[];
  source?: { text: string; href?: string };
  ref?: string;
  length: number;
  place?: Place;
}

export class TestPage extends Runner {
  private loaded: Loaded | undefined;
  private place: Place | undefined;
  private shelfCopy: Shelf = {};
  private decksCopy: Decks = {};
  private customCopy = '';
  private saving: Promise<void> = Promise.resolve();
  private reading = false;
  private generation = 0;

  constructor(root: HTMLElement, store: Store, locale: string) {
    super(root, store, locale);
    this.bindToolbar();
    store.onSettings((s) => this.onSettings(s));
    void this.reload();
  }

  private onSettings(s: Settings): void {
    const prev = this.settings;
    this.settings = s;
    const restart: (keyof Settings)[] = [
      'lang',
      'layout',
      'input',
      'list',
      'mode',
      'count',
      'time',
      'punct',
      'nums',
      'stopErr',
      'spaceFinish',
      'code',
      'noBack',
    ];
    if (restart.some((k) => prev[k] !== s[k])) void this.reload();
    else if (prev.view !== s.view || prev.hideExtra !== s.hideExtra) {
      this.typer?.setView(this.view());
      this.showNextKey();
    }
  }

  private modes(): Mode[] {
    return this.reading ? ['words', 'time', 'code'] : MODES;
  }

  private mode(): Mode {
    const m = this.settings.mode;
    return this.modes().includes(m) ? m : 'words';
  }

  private bindToolbar(): void {
    this.root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!el) return;
      const act = el.dataset['act'];
      const value = el.dataset['value'] ?? '';
      switch (act) {
        case 'mode':
          this.store.saveSettings({ mode: value as Mode });
          break;
        case 'length':
          this.store.saveSettings(
            this.mode() === 'time' ? { time: Number(value) } : { count: Number(value) },
          );
          break;
        case 'punct':
          this.store.saveSettings({ punct: !this.settings.punct });
          break;
        case 'nums':
          this.store.saveSettings({ nums: !this.settings.nums });
          break;
        case 'prev':
        case 'next-passage':
          void this.movePassage(act === 'prev' ? -1 : 1);
          break;
        case 'edit':
          this.openEditor();
          break;
        case 'save':
          void this.saveEditor();
          break;
        case 'cancel':
          this.closeEditor();
          break;
        case 'again':
          this.again();
          break;
        case 'new':
          void this.next();
          break;
      }
    });
    $<HTMLSelectElement>(this.root, '#code').addEventListener('change', (e) => {
      const code = (e.target as HTMLSelectElement).value as CodeLanguage;
      this.store.saveSettings({ code });
    });
    $<HTMLSelectElement>(this.root, '#book').addEventListener('change', (e) => {
      const book = (e.target as HTMLSelectElement).value;
      void this.saveShelf((s) => openBook(s, this.practice.lang, book)).then(() => this.reload());
    });
  }

  private seg(el: HTMLElement, act: string, items: [string, string][], value: string): void {
    el.replaceChildren(
      ...items.map(([v, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(v === value));
        b.dataset['act'] = act;
        b.dataset['value'] = v;
        b.textContent = label;
        return b;
      }),
    );
  }

  private renderToolbar(): void {
    const s = this.settings;
    const mode = this.mode();
    this.seg(
      $(this.root, '#modes'),
      'mode',
      this.modes().map((m) => [m, this.t(`mode.${m}` as MessageKey)]),
      mode,
    );
    const lengths = LENGTHS[mode];
    const lengthEl = $(this.root, '#lengths');
    lengthEl.hidden = !lengths;
    if (lengths) {
      const cur = mode === 'time' ? s.time : s.count;
      this.seg(
        lengthEl,
        'length',
        lengths.map((n) => [String(n), String(n)]),
        String(cur),
      );
    }
    const wordish = (mode === 'words' || mode === 'time') && supportsPunctuation(this.profile);
    for (const id of ['punct', 'nums'] as const) {
      const b = $(this.root, `[data-act="${id}"]`);
      b.hidden = !wordish;
      b.setAttribute('aria-pressed', String(s[id]));
    }
    // Shown once a book is loaded: not every language has books.
    if (mode !== 'books') $(this.root, '#book-nav').hidden = true;
    const code = $<HTMLSelectElement>(this.root, '#code');
    code.hidden = mode !== 'code';
    code.replaceChildren(
      ...Object.entries(CODE_LANGUAGES).map(
        ([id, name]) => new Option(name, id, false, id === s.code),
      ),
    );
    $(this.root, '#edit-btn').hidden = mode !== 'custom';
    $(this.root, '#reading-note').hidden = !this.reading;
  }

  private async reload(): Promise<void> {
    const gen = ++this.generation;
    this.closeEditor();
    this.practice = await resolvePractice(this.settings);
    const practiceProfile = profileFor(this.practice.lang, this.practice.input);
    this.reading = practiceProfile.typed === 'reading';
    const code = this.mode() === 'code';
    this.profile = code ? profileFor('en') : practiceProfile;
    this.renderToolbar();
    const layoutId = code && this.practice.lang !== 'en' ? 'en-windows' : this.practice.layout;
    const layout = layoutId ? await loadLayout(layoutId).catch(() => undefined) : undefined;
    if (gen !== this.generation) return;
    if (layout) this.setLayout(layout);
    let loaded: Loaded | undefined;
    try {
      loaded = await this.load();
    } catch {
      loaded = undefined;
    }
    if (gen !== this.generation) return;
    this.loaded = loaded;
    this.place = loaded?.place;
    if (!loaded) this.showMessage(this.t('test.loadError'));
    else if (!loaded.words.length)
      this.showMessage(
        this.t(this.mode() === 'books' ? 'books.none' : 'custom.empty'),
        this.mode() === 'custom',
      );
    else {
      this.renderSource();
      this.start(loaded.words);
    }
  }

  private async load(): Promise<Loaded> {
    const s = this.settings;
    const lang = this.practice.lang;
    switch (this.mode()) {
      case 'words':
      case 'time': {
        const list = await loadWordList(lang, this.practice.list);
        const count = this.mode() === 'time' ? CHUNK : s.count;
        const words = testWords(list, count, this.profile, {
          punct: s.punct,
          nums: s.nums,
          typable: this.typable,
        });
        return { words, length: this.mode() === 'time' ? s.time : s.count };
      }
      case 'quotes': {
        const count = (await loadIndex(lang)).texts?.count ?? 0;
        const i = await this.nextText(lang, count, TEXT_CHUNK);
        const words = splitText(await loadText(lang, i), this.profile);
        return { words, length: words.length, ref: `own:${i}` };
      }
      case 'books':
        return this.loadBook();
      case 'custom': {
        const text = await this.customText();
        const words = splitText(text, this.profile);
        return { words, length: words.length };
      }
      case 'code': {
        const { snippets } = await loadCode(s.code);
        const i = await this.nextText(`code-${s.code}`, snippets.length, snippets.length);
        const words = splitCode(snippets[i] ?? '', s.code);
        return { words, length: words.length, ref: `${s.code}:${i}` };
      }
    }
  }

  private nextText(name: string, count: number, chunk: number): Promise<number> {
    const next = this.saving.then(async () => {
      const decks = await this.store.get<Decks>(DECKS).then(
        (d) => d ?? {},
        () => this.decksCopy,
      );
      const { index, deck } = draw(decks[name], count, chunk);
      this.decksCopy = { ...decks, [name]: deck };
      await this.store.set(DECKS, this.decksCopy).catch(() => undefined);
      return index;
    });
    this.saving = next.then(() => undefined);
    return next;
  }

  private async shelf(): Promise<Shelf> {
    return this.store.get<Shelf>(SHELF).then(
      (s) => s ?? {},
      () => this.shelfCopy,
    );
  }

  private saveShelf(change: (s: Shelf) => Shelf): Promise<void> {
    this.saving = this.saving.then(async () => {
      this.shelfCopy = change(await this.shelf());
      await this.store.set(SHELF, this.shelfCopy).catch(() => undefined);
    });
    return this.saving;
  }

  private async loadBook(): Promise<Loaded> {
    const lang = this.practice.lang;
    const index = await loadIndex(lang);
    const { books } = index.books ? await loadBooks(lang) : { books: [] };
    const mine = (await this.shelf())[lang];
    const book = books.find((b) => b.id === mine?.current) ?? books[0];
    $(this.root, '#book-nav').hidden = !book;
    if (!book) return { words: [], length: 0 };
    const at = clampPassage(mine?.books[book.id]?.index ?? 0, book.passages);
    $(this.root, '#book').replaceChildren(
      ...books.map((b) => new Option(`${b.title} · ${b.author}`, b.id, false, b.id === book.id)),
    );
    const passage = $<HTMLAnchorElement>(this.root, '#passage');
    passage.textContent = this.t('books.passage', { n: at + 1, total: book.passages });
    passage.hash = book.id;
    const text = await loadPassage(lang, book.id, at);
    const words = splitText(text, this.profile);
    return {
      words,
      length: words.length,
      ref: `${book.id}:${at}`,
      place: { book, index: at },
      source: {
        text: this.t('source.book', {
          title: book.title,
          author: book.author,
          year: String(book.year),
        }),
      },
    };
  }

  private async movePassage(step: number): Promise<void> {
    if (!this.place) return this.reload();
    const { book, index } = this.place;
    const to = (index + step + book.passages) % book.passages;
    this.place = { book, index: to };
    await this.saveShelf((s) => openBook(s, this.practice.lang, book.id, to));
    await this.reload();
  }

  protected async next(): Promise<void> {
    if (this.mode() === 'books') await this.movePassage(1);
    else await this.reload();
    this.typer?.focus();
  }

  private customText(): Promise<string> {
    return this.store.get<string>(CUSTOM_TEXT).then(
      (text) => text ?? '',
      () => this.customCopy,
    );
  }

  private openEditor(): void {
    const ed = $(this.root, '#editor');
    const area = $<HTMLTextAreaElement>(ed, 'textarea');
    void this.customText().then((text) => {
      area.value = text;
      ed.hidden = false;
      area.focus();
    });
  }

  private closeEditor(): void {
    $(this.root, '#editor').hidden = true;
  }

  private async saveEditor(): Promise<void> {
    const area = $<HTMLTextAreaElement>(this.root, '#editor textarea');
    this.customCopy = cleanText(area.value);
    await this.store.set(CUSTOM_TEXT, this.customCopy).catch(() => undefined);
    this.closeEditor();
    if (this.mode() !== 'custom') this.store.saveSettings({ mode: 'custom' });
    else await this.reload();
    this.typer?.focus();
  }

  private renderSource(): void {
    const el = $(this.root, '#source');
    const src = this.loaded?.source;
    if (!src) {
      el.replaceChildren();
      return;
    }
    if (src.href) {
      const a = document.createElement('a');
      a.href = src.href;
      a.rel = 'noopener';
      a.target = '_blank';
      a.textContent = src.text;
      el.replaceChildren(a);
    } else el.textContent = src.text;
  }

  protected override isCode(): boolean {
    return this.mode() === 'code';
  }

  protected override options(): Partial<Options> {
    const time = this.mode() === 'time';
    return { ...super.options(), timeLimit: time ? this.settings.time : 0, endless: time };
  }

  protected override shareDetails(r: ResultRecord): string[] {
    const details = super.shareDetails(r);
    if (r.mode === 'code') return [details.at(-1) ?? '', codeName(this.settings.code)];
    const title = this.loaded?.place?.book.title;
    if (title) return [details[0] ?? '', title];
    if ((r.mode === 'words' || r.mode === 'time') && supportsPunctuation(this.profile)) {
      if (this.settings.punct) details.push(this.t('test.punct'));
      if (this.settings.nums) details.push(this.t('test.nums'));
    }
    return details;
  }

  protected again(): void {
    if (this.loaded?.words.length) this.start(this.loaded.words);
    else void this.reload();
    this.typer?.focus();
  }

  protected override async moreWords(s: Session): Promise<void> {
    const list = await loadWordList(this.practice.lang, this.practice.list);
    if (s !== this.session) return;
    const opts = { punct: this.settings.punct, nums: this.settings.nums, typable: this.typable };
    s.addWords(testWords(list, CHUNK, this.profile, opts));
    this.typer?.refreshWords();
  }

  protected async finished(r: Result, s: Session): Promise<void> {
    const mode = this.mode();
    const length = this.loaded?.length ?? 0;
    const place = this.loaded?.place;
    const key = recordKey({
      lang: this.practice.lang,
      mode,
      length,
      punct: this.settings.punct && supportsPunctuation(this.profile),
      nums: this.settings.nums && supportsPunctuation(this.profile),
      code: this.settings.code,
      list: this.practice.list,
    });
    const record = this.record(r, { mode, length, ref: this.loaded?.ref });
    if (place)
      await this.saveShelf((b) =>
        finishPassage(b, this.practice.lang, place.book.id, place.index, place.book.passages),
      );
    const check = await checkRecord(this.store, key, r);
    if (s === this.session) this.showRecord(check);
    await this.store.addResult(record);
    if (s === this.session) await this.showGoal();
  }

  private showMessage(text: string, edit = false): void {
    const el = $(this.root, '#message');
    $(el, 'span').textContent = text;
    $(el, '[data-act="edit"]').hidden = !edit;
    el.hidden = false;
    this.typerEl.hidden = true;
    $(this.root, '#result').hidden = true;
    this.kb.show('');
    $(this.root, '#counter').textContent = '';
    $(this.root, '#source').replaceChildren();
  }
}
