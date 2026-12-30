import { type Finger, type KeyPos, type Layout, fingerFor } from '../data/types';
import type { KeyStat } from '../engine/session';

const FINGER_CLASS: Record<Finger, string> = {
  lp: 'f0',
  lr: 'f1',
  lm: 'f2',
  li: 'f3',
  ri: 'f4',
  rm: 'f5',
  rr: 'f6',
  rp: 'f7',
  th: 'f8',
};

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

const range = (row: string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${row}${String(from + i).padStart(2, '0')}`);

export function hasExtraKey(layout: Layout): boolean {
  const own = (layout.keys['B00'] ?? []).slice(0, 2).filter(Boolean);
  if (!own.length || layout.lang === 'uk') return false;
  const others = new Set(
    Object.entries(layout.keys).flatMap(([pos, l]) => (pos === 'B00' ? [] : l.slice(0, 2))),
  );
  return own.some((ch) => !others.has(ch));
}

type Wide = [label: string, pos: string, units: number, finger?: Finger];

const BOTTOM: Record<'pc' | 'mac', Wide[]> = {
  pc: [
    ['Ctrl', 'ctrlL', 1.25],
    ['Win', 'winL', 1.25],
    ['Alt', 'altL', 1.25],
    ['', 'A03', 6.25, 'th'],
    ['Alt', 'altR', 1.25],
    ['Win', 'winR', 1.25],
    ['☰', 'menu', 1.25],
    ['Ctrl', 'ctrlR', 1.25],
  ],
  mac: [
    ['⌃', 'ctrlL', 1.25],
    ['⌥', 'altL', 1.25],
    ['⌘', 'cmdL', 1.25],
    ['', 'A03', 6.25, 'th'],
    ['⌘', 'cmdR', 1.25],
    ['⌥', 'altR', 1.25],
    ['⌃', 'ctrlR', 2.5],
  ],
};

export function keyboardHtml(layout: Layout, next = ''): string {
  const iso = hasExtraKey(layout);
  // The key by Enter: above it on American keyboards, to its left on European ones.
  const by = layout.keys['C12']?.[0] ? 'C12' : 'D13';
  const jis = !!layout.keys['B11']?.[0];
  const mac = layout.platform === 'macos';
  const rows: (string | Wide)[][] = [
    [...range('E', 0, 12), ['⌫', 'back', 2, 'rp']],
    [
      ['Tab', 'tab', 1.5, 'lp'],
      ...range('D', 1, 12),
      iso ? ['Enter', 'enter', 1.5, 'rp'] : [by, by, 1.5, 'rp'],
    ],
    [
      ['Caps', 'caps', 1.75, 'lp'],
      ...range('C', 1, 11),
      ...(iso ? [by] : []),
      iso ? ['', 'enter', 1.25, 'rp'] : ['Enter', 'enter', 2.25, 'rp'],
    ],
    [
      ['Shift', 'shiftL', iso ? 1.25 : 2.25, 'lp'],
      ...(iso ? ['B00'] : []),
      ...range('B', 1, jis ? 11 : 10),
      ['Shift', 'shiftR', jis ? 1.75 : 2.75, 'rp'],
    ],
    BOTTOM[mac ? 'mac' : 'pc'],
  ];
  const char = (pos: string) => {
    const [normal = '', shift = ''] = layout.keys[pos] ?? [];
    const upper = shift && shift !== normal.toUpperCase() ? shift : '';
    return `${upper ? `<small>${esc(upper)}</small>` : ''}${esc(normal)}`;
  };
  const altgr = Object.values(layout.keys).some((l) => l[2]);
  let h = '';
  rows.forEach((row, r) => {
    h += '<div>';
    for (const key of row) {
      const [label, pos, units, finger] = typeof key === 'string' ? ([key, key, 1] as Wide) : key;
      const own = /^[B-E]\d\d$/.test(pos);
      const f = own ? fingerFor(pos) : finger;
      const cls = [f && FINGER_CLASS[f], !own && 'fn', pos === next && 'next'];
      // The tall Enter of European keyboards is drawn as two joined parts.
      if (iso && pos === 'enter') cls.push(r === 1 ? 'enter-up' : 'enter-low');
      const text = own ? char(pos) : pos === 'altR' && altgr && !mac ? 'AltGr' : esc(label);
      const width = units === 1 ? '' : ` style="--u:${units}"`;
      h += `<kbd class="${cls.filter(Boolean).join(' ')}" data-pos="${pos}"${width}>${text}</kbd>`;
    }
    h += '</div>';
  });
  return h;
}

export interface KeyHit {
  pos: KeyPos;
  shift: boolean;
  altgr: boolean;
}

export function charMap(layout: Layout): Map<string, KeyHit> {
  const map = new Map<string, KeyHit>([
    [' ', { pos: 'A03', shift: false, altgr: false }],
    ['\n', { pos: 'enter', shift: false, altgr: false }],
  ]);
  const extra = hasExtraKey(layout);
  for (let level = 0; level < 4; level++) {
    for (const [pos, levels] of Object.entries(layout.keys)) {
      if (pos === 'B00' && !extra) continue; // not on the real keyboard
      const ch = levels[level];
      if (ch && !map.has(ch)) map.set(ch, { pos, shift: level % 2 === 1, altgr: level >= 2 });
    }
  }
  return map;
}

const leftHand = (pos: KeyPos) => ['lp', 'lr', 'lm', 'li'].includes(fingerFor(pos));

export class KeyboardView {
  private readonly root: HTMLElement;
  private map = new Map<string, KeyHit>();
  private lit: Element[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  setLayout(layout: Layout): void {
    this.root.innerHTML = keyboardHtml(layout);
    this.map = charMap(layout);
    this.lit = [];
  }

  heat(
    stats: Record<string, KeyStat>,
    label: (key: { n: number; rate: number; ms: number }) => string,
    by: 'errors' | 'speed' = 'errors',
  ): void {
    const perKey = new Map<string, KeyStat>();
    for (const [ch, s] of Object.entries(stats)) {
      const hit = this.map.get(ch) ?? this.map.get(ch.toLowerCase());
      if (!hit) continue;
      const t = perKey.get(hit.pos) ?? { n: 0, e: 0, ms: 0 };
      t.n += s.n;
      t.e += s.e;
      t.ms += s.ms;
      perKey.set(hit.pos, t);
    }
    this.root.classList.add('heat');
    this.root.classList.toggle('slow', by === 'speed');
    const right = (s: KeyStat) => s.n - s.e;
    const pressed = [...perKey.values()].filter((s) => s.n >= 5);
    const total = pressed.reduce((sum, s) => sum + right(s), 0);
    const meanMs = total ? pressed.reduce((sum, s) => sum + s.ms, 0) / total : 0;
    for (const el of this.root.querySelectorAll<HTMLElement>('kbd[data-pos]')) {
      const s = perKey.get(el.dataset['pos'] ?? '');
      // Without a correct press there is no time to show.
      if (!s || s.n < 5 || (by === 'speed' && !right(s))) {
        el.style.removeProperty('--heat');
        el.classList.remove('hot');
        el.removeAttribute('title');
        continue;
      }
      const rate = s.e / s.n;
      const ms = right(s) ? s.ms / right(s) : 0;
      // Full color: 20 % errors or more, or twice the average time.
      const heat = by === 'errors' ? rate / 0.2 : meanMs ? ms / meanMs - 1 : 0;
      el.style.setProperty('--heat', `${Math.round(Math.min(1, Math.max(0, heat)) * 100)}%`);
      el.classList.toggle('hot', heat > 0.5); // the letter turns dark to stay readable
      el.title = label({ n: s.n, rate, ms });
    }
  }

  show(ch: string): void {
    for (const el of this.lit) el.classList.remove('next');
    this.lit = [];
    const lower = ch.toLowerCase();
    const hit = this.map.get(ch) ?? (lower !== ch ? this.map.get(lower) : undefined);
    if (!hit) return;
    const shift = hit.shift || (lower !== ch && !this.map.has(ch));
    const ids = [hit.pos];
    if (shift) ids.push(leftHand(hit.pos) ? 'shiftR' : 'shiftL');
    if (hit.altgr) ids.push('altR');
    for (const id of ids)
      for (const el of this.root.querySelectorAll(`[data-pos="${id}"]`)) {
        el.classList.add('next');
        this.lit.push(el);
      }
  }
}
