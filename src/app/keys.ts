import type { Layout } from '../data/types';
import { type KeyHit, charMap } from './keyboard';

const LEADS = Array.from('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ');
const VOWELS = Array.from('ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ');
const TAILS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const COMPOUND: Record<string, string> = {
  ㅘ: 'ㅗㅏ',
  ㅙ: 'ㅗㅐ',
  ㅚ: 'ㅗㅣ',
  ㅝ: 'ㅜㅓ',
  ㅞ: 'ㅜㅔ',
  ㅟ: 'ㅜㅣ',
  ㅢ: 'ㅡㅣ',
  ㄳ: 'ㄱㅅ',
  ㄵ: 'ㄴㅈ',
  ㄶ: 'ㄴㅎ',
  ㄺ: 'ㄹㄱ',
  ㄻ: 'ㄹㅁ',
  ㄼ: 'ㄹㅂ',
  ㄽ: 'ㄹㅅ',
  ㄾ: 'ㄹㅌ',
  ㄿ: 'ㄹㅍ',
  ㅀ: 'ㄹㅎ',
  ㅄ: 'ㅂㅅ',
};

const HANGUL = 0xac00;

export function jamo(ch: string): string[] | undefined {
  const i = (ch.codePointAt(0) ?? 0) - HANGUL;
  if (i < 0 || i >= 11172) return undefined;
  const parts = [LEADS[Math.floor(i / 588)], VOWELS[Math.floor((i % 588) / 28)], TAILS[i % 28]];
  return parts.flatMap((p) => Array.from(COMPOUND[p ?? ''] ?? p ?? ''));
}

export const isJamoVowel = (ch: string) => VOWELS.includes(ch);
export const canEndSyllable = (ch: string) => TAILS.includes(ch);

export function syllable(lead: string, vowel: string, tail = ''): string {
  const l = LEADS.indexOf(lead);
  const v = VOWELS.indexOf(vowel);
  return String.fromCodePoint(HANGUL + (l * 21 + v) * 28 + Math.max(0, TAILS.indexOf(tail)));
}

const DUBEOLSIK: Record<string, string> = {
  D01: 'ㅂㅃ',
  D02: 'ㅈㅉ',
  D03: 'ㄷㄸ',
  D04: 'ㄱㄲ',
  D05: 'ㅅㅆ',
  D06: 'ㅛ',
  D07: 'ㅕ',
  D08: 'ㅑ',
  D09: 'ㅐㅒ',
  D10: 'ㅔㅖ',
  C01: 'ㅁ',
  C02: 'ㄴ',
  C03: 'ㅇ',
  C04: 'ㄹ',
  C05: 'ㅎ',
  C06: 'ㅗ',
  C07: 'ㅓ',
  C08: 'ㅏ',
  C09: 'ㅣ',
  B01: 'ㅋ',
  B02: 'ㅌ',
  B03: 'ㅊ',
  B04: 'ㅍ',
  B05: 'ㅠ',
  B06: 'ㅜ',
  B07: 'ㅡ',
};

export function withJamo(layout: Layout): Layout {
  const keys = { ...layout.keys };
  for (const [pos, pair] of Object.entries(DUBEOLSIK)) {
    const [normal = '', shift = normal] = Array.from(pair);
    keys[pos] = [normal, shift, '', ''];
  }
  return { ...layout, keys };
}

export class Keys {
  readonly map: Map<string, KeyHit>;
  private readonly dead = new Map<string, [string, string]>();
  private readonly xsystem: boolean;

  constructor(layout: Layout, xsystem = false) {
    this.map = charMap(layout);
    this.xsystem = xsystem;
    for (const [mark, results] of Object.entries(layout.dead))
      for (const [base, ch] of Object.entries(results))
        if (this.map.has(mark) && this.map.has(base) && !this.dead.has(ch))
          this.dead.set(ch, [mark, base]);
  }

  usesDead(ch: string): boolean {
    return !this.map.has(ch) && this.dead.has(ch);
  }

  sequence(ch: string): string[] | undefined {
    if (this.map.has(ch)) return [ch];
    const dead = this.dead.get(ch);
    if (dead) return dead;
    const korean = jamo(ch);
    if (korean) return korean.every((j) => this.map.has(j)) ? korean : undefined;
    const [base = '', ...marks] = Array.from(ch.normalize('NFD'));
    if (this.xsystem && /^[cghjsu]$/i.test(base) && marks.length === 1) return [base, 'x'];
    for (const m of marks) {
      if (!this.map.has(m)) continue;
      const rest = this.sequence((base + marks.filter((x) => x !== m).join('')).normalize('NFC'));
      if (rest) return [...rest, m];
    }
    return undefined;
  }

  all(text: string): string[] | undefined {
    const out: string[] = [];
    for (const ch of text.normalize('NFC')) {
      const seq = this.sequence(ch);
      if (!seq) return undefined;
      out.push(...seq);
    }
    return out;
  }

  next(unit: string, typed = ''): string {
    const done = typed ? (this.all(typed)?.length ?? 0) : 0;
    return this.all(unit)?.[done] ?? '';
  }
}
