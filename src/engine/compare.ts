import { type Fold, graphemes, nfd } from './text';

export type Mark = 'untyped' | 'ok' | 'pending' | 'bad';

export interface Target {
  readonly text: string;
  readonly units: readonly string[];
  readonly keys: readonly string[];
  readonly key: string;
}

export function makeTarget(text: string, lang: string, fold: Fold): Target {
  const units = graphemes(text, lang);
  const keys = units.map((u) => fold(nfd(u)));
  return { text: text.normalize('NFC'), units, keys, key: keys.join('') };
}

export interface WordState {
  marks: Mark[];
  extra: string[];
  complete: boolean;
  onTrack: boolean;
  caret: number;
}

function partialMarks(seg: string, k: string): boolean {
  const want = Array.from(k);
  const got = Array.from(seg);
  if (got.length >= want.length || got[0] !== want[0]) return false;
  return got.slice(1).every((m) => /\p{M}/u.test(m) && want.includes(m, 1));
}

export function compareWord(target: Target, typed: string, lang: string, fold: Fold): WordState {
  const t = fold(nfd(typed));
  const marks: Mark[] = [];
  let pos = 0;
  let caret = target.units.length;
  let reordered = false;
  for (let i = 0; i < target.keys.length; i++) {
    const k = target.keys[i] ?? '';
    const seg = t.slice(pos, pos + k.length);
    if (seg === '') {
      marks.push('untyped');
      if (caret === target.units.length) caret = i;
    } else if (seg === k) {
      marks.push('ok');
    } else if (pos + seg.length === t.length && (k.startsWith(seg) || partialMarks(seg, k))) {
      reordered = !k.startsWith(seg) && target.key.startsWith(t.slice(0, pos));
      marks.push('pending');
      if (caret === target.units.length) caret = i;
    } else {
      marks.push('bad');
    }
    pos += k.length;
  }
  const rest = t.slice(pos);
  const extra = rest ? graphemes(rest.normalize('NFC'), lang) : [];
  return {
    marks,
    extra,
    complete: t === target.key,
    onTrack: reordered || target.key.startsWith(t),
    caret,
  };
}
