import { romajiRestOk, romajiToKana } from './romaji';
import { xRestOk, xToEsperanto } from './xsystem';
import type { Profile } from './session';

const RTL = new Set(['ar', 'arz', 'ckb', 'dv', 'fa', 'he', 'ks', 'ps', 'sd', 'ug', 'ur', 'yi']);
const UNSPACED = new Set(['bo', 'dz', 'ja', 'km', 'lo', 'my', 'th', 'zh', 'yue']);
const MARKS = new Set(['ar', 'arz', 'fa', 'he', 'ps', 'sd', 'ur', 'yi', 'ckb']);

export type InputMode = 'native' | 'romaji' | 'pinyin' | 'ime' | 'xsystem';

export function profileFor(lang: string, mode: InputMode = 'native'): Profile {
  const base = lang.split('-')[0] ?? lang;
  const p: Profile = {
    lang,
    dir: RTL.has(base) ? 'rtl' : 'ltr',
    spaced: !UNSPACED.has(base),
    fold: MARKS.has(base) ? 'marks' : base === 'ko' ? 'hangul' : base === 'ja' ? 'kana' : 'none',
    liveComposition: true,
    typed: 'text',
  };
  if (mode === 'ime') p.liveComposition = false;
  if (mode === 'pinyin') {
    p.typed = 'reading';
    p.spaced = true;
  }
  if (mode === 'xsystem') {
    p.transform = (typed) => {
      const { text, rest } = xToEsperanto(typed);
      return { text, rest, restOk: (remaining) => xRestOk(rest, remaining) };
    };
  }
  if (mode === 'romaji') {
    p.typed = 'reading';
    p.transform = (typed) => {
      const { text, rest } = romajiToKana(typed);
      return { text, rest, restOk: (remaining) => romajiRestOk(rest, remaining) };
    };
  }
  return p;
}
