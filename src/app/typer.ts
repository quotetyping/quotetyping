import type { Change, Session } from '../engine/session';

export interface TyperView {
  layout: 'rows' | 'tape';
  hideExtra: boolean;
}

export type TyperEvent =
  | { type: 'start' }
  | { type: 'key'; ok: boolean }
  | { type: 'reject' }
  | { type: 'move' }
  | { type: 'finish' }
  | { type: 'enter' }
  | { type: 'escape' }
  | { type: 'tab' }
  | { type: 'caps'; on: boolean }
  | { type: 'code'; code: string };

const AHEAD = 120;
const BEHIND = 40;

const MARK_CLASS = { untyped: '', ok: 'ok', pending: 'pend', bad: 'bad' } as const;

const PLAIN: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '„': '"' };
export const plainQuotes = (typed: string, word: string): string =>
  typed.replace(/[‘’“”„]/g, (c) => (word.includes(c) ? c : (PLAIN[c] ?? c)));

export const onTouch = (): boolean => matchMedia('(pointer: coarse)').matches;

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

export class Typer {
  readonly root: HTMLElement;
  readonly input: HTMLTextAreaElement;
  private readonly box: HTMLElement;
  private readonly line: HTMLElement;
  private readonly caret: HTMLElement;
  private session: Session;
  private view: TyperView;
  private els: HTMLElement[] = [];
  private first = 0;
  private timer = 0;
  private touched = -Infinity;
  private readonly listeners = new Set<(e: TyperEvent) => void>();
  private readonly cleanup: (() => void)[] = [];

  constructor(root: HTMLElement, session: Session, view: TyperView) {
    this.root = root;
    this.session = session;
    this.view = view;
    root.classList.add('typer');
    root.innerHTML =
      '<div class="typer-box"><div class="typer-line"></div><div class="typer-caret" aria-hidden="true"></div></div>' +
      '<textarea class="typer-input" autocomplete="off" autocorrect="off" autocapitalize="off" ' +
      'spellcheck="false" rows="1" enterkeyhint="next"></textarea>';
    this.box = root.querySelector('.typer-box') as HTMLElement;
    this.line = root.querySelector('.typer-line') as HTMLElement;
    this.caret = root.querySelector('.typer-caret') as HTMLElement;
    this.input = root.querySelector('.typer-input') as HTMLTextAreaElement;
    this.input.setAttribute('aria-label', root.dataset['label'] ?? 'Text to type');
    this.bind();
    this.load(session);
  }

  on(fn: (e: TyperEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: TyperEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  load(session: Session): void {
    this.stopTimer();
    this.session = session;
    const p = session.profile;
    this.root.dir = p.dir;
    this.root.lang = p.lang;
    this.root.classList.toggle('unspaced', !p.spaced);
    this.root.classList.toggle('readings', p.typed === 'reading');
    this.root.dataset['layout'] = this.view.layout;
    this.input.lang = p.lang;
    this.input.dir = p.dir;
    this.input.value = '';
    this.first = 0;
    this.line.style.transform = '';
    this.line.innerHTML = '';
    this.els = [];
    this.appendWords();
    // Jump to the start without the caret/tape animation.
    this.root.classList.add('still');
    this.place();
  }

  setView(view: TyperView): void {
    this.view = view;
    this.root.dataset['layout'] = view.layout;
    this.load(this.session);
  }

  mark(i: number): void {
    if (this.els[i]?.classList.contains('ghost')) return;
    this.line.querySelector('.ghost')?.classList.remove('ghost');
    this.els[i]?.classList.add('ghost');
  }

  focus(byUser = false): void {
    if (!byUser && onTouch() && performance.now() - this.touched > 1000) return;
    this.input.focus({ preventScroll: true });
  }

  destroy(): void {
    this.stopTimer();
    for (const fn of this.cleanup) fn();
    this.listeners.clear();
  }

  private wordHtml(i: number): string {
    const slot = this.session.slots[i];
    if (!slot) return '';
    let h = '';
    const { units } = slot.target;
    const { marks, extra } = slot.state;
    const own = slot.word.tokens;
    // One token per letter; text that was changed for comparison has no colors.
    const tokens = own?.length === units.length ? own : undefined;
    for (let j = 0; j < units.length; j++) {
      const token = tokens?.[j];
      const cls = [MARK_CLASS[marks[j] ?? 'untyped'], token && `t-${token}`]
        .filter(Boolean)
        .join(' ');
      h += cls
        ? `<span class="${cls}">${esc(units[j] ?? '')}</span>`
        : `<span>${esc(units[j] ?? '')}</span>`;
    }
    if (!this.view.hideExtra) for (const x of extra) h += `<span class="x">${esc(x)}</span>`;
    return h;
  }

  private paint(i: number): void {
    const el = this.els[i];
    const slot = this.session.slots[i];
    if (!el || !slot) return;
    el.innerHTML = this.wordHtml(i);
    el.classList.toggle('err', i < this.session.index && !slot.state.complete);
  }

  private appendWords(): void {
    const from = this.els.length;
    const to = Math.min(this.session.slots.length, this.session.index + AHEAD);
    if (to - from < AHEAD / 3 && to < this.session.slots.length) return;
    if (to <= from) return;
    const frag = document.createDocumentFragment();
    for (let i = from; i < to; i++) {
      const el = document.createElement('div');
      el.className = 'w';
      el.innerHTML = this.wordHtml(i);
      const word = this.session.slots[i]?.word;
      // Typed by reading (romaji, pinyin): the word itself is shown above it by the styles.
      if (word?.reading && word.reading !== word.text && this.session.profile.typed === 'reading')
        el.dataset['word'] = word.text;
      if (word?.indent) el.style.paddingInlineStart = `${word.indent}ch`;
      frag.append(el);
      this.els.push(el);
      // Code: a line break after the word (and blank lines), shown as full-width spacers.
      for (let b = 0; b < (word?.br ?? 0); b++) {
        const br = document.createElement('div');
        br.className = b ? 'br blank' : 'br';
        frag.append(br);
      }
    }
    this.line.append(frag);
  }

  private removeWord(i: number): void {
    const el = this.els[i];
    if (!el) return;
    while (el.nextElementSibling?.classList.contains('br')) el.nextElementSibling.remove();
    el.remove();
  }

  private trimTape(): void {
    const keep = this.session.index - BEHIND;
    if (keep - this.first < BEHIND) return;
    for (let i = this.first; i < keep; i++) this.removeWord(i);
    this.first = keep;
    // The remaining words shift: move the tape without animating the jump.
    this.root.classList.add('still');
    this.session.lockedBefore = Math.max(this.session.lockedBefore, keep);
  }

  private place(): void {
    const s = this.session;
    const el = this.els[s.index];
    if (!el) return;
    const rtl = s.profile.dir === 'rtl';
    const spans = el.children;
    const caretUnit = s.current.state.caret;
    const n = this.view.hideExtra ? Math.min(caretUnit, s.current.target.units.length) : caretUnit;
    const typedAll = !!s.current.typed && n >= s.current.target.units.length;
    const at = typedAll ? spans[spans.length - 1] : spans[n];
    let x: number;
    if (!at) x = el.offsetLeft + (rtl ? el.offsetWidth : 0);
    else if (typedAll)
      x = (at as HTMLElement).offsetLeft + (rtl ? 0 : (at as HTMLElement).offsetWidth);
    else x = (at as HTMLElement).offsetLeft + (rtl ? (at as HTMLElement).offsetWidth : 0);
    let y = el.offsetTop;
    if (this.view.layout === 'tape') {
      const c = this.box.clientWidth / 2;
      this.line.style.transform = `translateX(${c - x}px)`;
      x = c;
      y = 0;
    } else {
      y -= this.els[this.first]?.offsetTop ?? 0;
    }
    // A word too long for the line: stop at the edge, or the page would scroll after the input.
    x = Math.max(0, Math.min(x, this.box.clientWidth));
    const t = `translate(${x}px,${y}px)`;
    this.caret.style.transform = t;
    this.input.style.transform = t;
    if (this.root.classList.contains('still')) {
      void this.root.offsetWidth;
      this.root.classList.remove('still');
    }
  }

  private scrollLines(): void {
    const cur = this.els[this.session.index];
    const top = this.els[this.first];
    if (!cur || !top) return;
    const lineH = cur.offsetHeight;
    // Code shows more lines and keeps a few of them above the caret.
    const above = this.root.classList.contains('code') ? 3 : 1;
    if (cur.offsetTop - top.offsetTop < lineH * (above + 0.5)) return;
    let k = this.first;
    while (k < this.session.index && this.els[k]?.offsetTop === top.offsetTop) k++;
    for (let i = this.first; i < k; i++) this.removeWord(i);
    this.first = k;
    this.session.lockedBefore = k;
  }

  private apply(change: Change): void {
    const s = this.session;
    if (change.kind === 'none') return;
    if (change.kind === 'reject') {
      this.input.value = change.value;
      this.emit({ type: 'reject' });
      this.paint(s.index);
      return;
    }
    if (change.kind === 'word') {
      this.paint(change.index);
    } else if (change.kind === 'move') {
      this.input.value = change.value;
      this.paint(change.from);
      this.paint(change.index);
      this.appendWords();
      if (this.view.layout === 'rows') this.scrollLines();
      else this.trimTape();
      this.emit({ type: 'move' });
    } else if (change.kind === 'finish') {
      this.paint(s.index);
      this.stopTimer();
      this.emit({ type: 'finish' });
      return;
    }
    this.place();
  }

  refreshWords(): void {
    this.appendWords();
  }

  private ensureStarted(): void {
    if (this.timer || this.session.finished) return;
    if (this.session.started) {
      this.timer = window.setInterval(() => this.apply(this.session.tick()), 1000);
      this.emit({ type: 'start' });
    }
  }

  private stopTimer(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
  }

  pause(): void {
    this.session.pause();
    this.stopTimer();
  }

  private handleValue(value: string, composing: boolean): void {
    const s = this.session;
    if (s.finished) return;
    if (s.paused) s.resume();
    const keysBefore = s.keys;
    const errorsBefore = s.errors;
    // Phone keyboards may insert a space (or several words) at once: split on spaces.
    const parts = s.profile.spaced && !composing ? value.split(/[ \n]/) : [value];
    parts.forEach((part, i) => {
      if (i > 0) this.apply(s.commit());
      if (!s.finished) this.apply(s.input(plainQuotes(part, s.current.word.text), composing));
    });
    if (parts.length > 1 && !s.finished) this.input.value = s.current.typed;
    if (s.keys > keysBefore) this.emit({ type: 'key', ok: s.errors === errorsBefore });
    this.ensureStarted();
  }

  private bind(): void {
    const input = this.input;
    const listen = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | Window,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
    ) => {
      el.addEventListener(type, fn as EventListener);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener));
    };

    listen(input, 'beforeinput', (e) => {
      const s = this.session;
      const t = e.inputType;
      if (t === 'insertFromPaste' || t === 'insertFromDrop' || t.startsWith('history')) {
        e.preventDefault();
        return;
      }
      if (t === 'insertLineBreak' || t === 'insertParagraph') {
        e.preventDefault();
        if (s.current.typed) {
          this.apply(s.commit('enter'));
          this.ensureStarted();
        } else this.emit({ type: 'enter' });
        return;
      }
      if (t === 'insertText' && e.data === ' ' && !e.isComposing && s.profile.spaced) {
        e.preventDefault();
        if (s.finished) return;
        const before = s.errors;
        const keys = s.keys;
        this.apply(s.commit());
        if (s.keys > keys) this.emit({ type: 'key', ok: s.errors === before });
        this.ensureStarted();
        return;
      }
      if (t.startsWith('delete') && !s.canErase()) e.preventDefault();
    });

    listen(input, 'input', (e) => {
      this.handleValue(input.value, (e as InputEvent).isComposing);
    });

    listen(input, 'compositionend', () => {
      this.handleValue(input.value, false);
    });

    listen(input, 'keydown', (e) => {
      if (e.getModifierState) this.emit({ type: 'caps', on: e.getModifierState('CapsLock') });
      this.emit({ type: 'code', code: e.code });
      if (e.isComposing) return;
      // Shift+Tab leaves the text the usual way; Tab alone is a shortcut.
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        this.emit({ type: 'tab' });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.emit({ type: 'escape' });
      } else if (e.key === 'Backspace' && input.value === '') {
        e.preventDefault();
        this.apply(this.session.back());
      }
    });

    listen(window, 'pointerup', () => (this.touched = performance.now()));
    listen(this.root, 'pointerdown', (e) => {
      // A finger: only the click that follows counts as a tap and may open the keyboard.
      if (e.target === input || e.pointerType === 'touch') return;
      e.preventDefault();
      this.focus(true);
    });
    listen(this.root, 'click', (e) => {
      if (e.target !== input) this.focus(true);
      // On touch screens the field lies over the text (typer.css): a tap must not move its cursor.
      else input.setSelectionRange(input.value.length, input.value.length);
    });

    // Re-measure when the layout changes under us: window resize, web fonts finishing loading.
    listen(window, 'resize', () => this.place());
    const ro = new ResizeObserver(() => this.place());
    ro.observe(this.line);
    this.cleanup.push(() => ro.disconnect());
    void document.fonts.ready.then(() => this.place());
    listen(
      document.fonts as unknown as HTMLElement,
      'loadingdone' as keyof HTMLElementEventMap,
      () => this.place(),
    );
  }
}
