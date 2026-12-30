const ROWS: Record<string, string> = {
  a: 'あ',
  i: 'い',
  u: 'う',
  e: 'え',
  o: 'お',
  ka: 'か',
  ki: 'き',
  ku: 'く',
  ke: 'け',
  ko: 'こ',
  ca: 'か',
  cu: 'く',
  co: 'こ',
  qu: 'く',
  sa: 'さ',
  si: 'し',
  shi: 'し',
  su: 'す',
  se: 'せ',
  so: 'そ',
  ta: 'た',
  ti: 'ち',
  chi: 'ち',
  tu: 'つ',
  tsu: 'つ',
  te: 'て',
  to: 'と',
  na: 'な',
  ni: 'に',
  nu: 'ぬ',
  ne: 'ね',
  no: 'の',
  ha: 'は',
  hi: 'ひ',
  hu: 'ふ',
  fu: 'ふ',
  he: 'へ',
  ho: 'ほ',
  ma: 'ま',
  mi: 'み',
  mu: 'む',
  me: 'め',
  mo: 'も',
  ya: 'や',
  yu: 'ゆ',
  yo: 'よ',
  ra: 'ら',
  ri: 'り',
  ru: 'る',
  re: 'れ',
  ro: 'ろ',
  wa: 'わ',
  wo: 'を',
  nn: 'ん',
  "n'": 'ん',
  xn: 'ん',
  ga: 'が',
  gi: 'ぎ',
  gu: 'ぐ',
  ge: 'げ',
  go: 'ご',
  za: 'ざ',
  zi: 'じ',
  ji: 'じ',
  zu: 'ず',
  ze: 'ぜ',
  zo: 'ぞ',
  da: 'だ',
  di: 'ぢ',
  du: 'づ',
  de: 'で',
  do: 'ど',
  ba: 'ば',
  bi: 'び',
  bu: 'ぶ',
  be: 'べ',
  bo: 'ぼ',
  pa: 'ぱ',
  pi: 'ぴ',
  pu: 'ぷ',
  pe: 'ぺ',
  po: 'ぽ',
  vu: 'ゔ',
  va: 'ゔぁ',
  vi: 'ゔぃ',
  ve: 'ゔぇ',
  vo: 'ゔぉ',
  kya: 'きゃ',
  kyu: 'きゅ',
  kyo: 'きょ',
  gya: 'ぎゃ',
  gyu: 'ぎゅ',
  gyo: 'ぎょ',
  sya: 'しゃ',
  syu: 'しゅ',
  syo: 'しょ',
  sha: 'しゃ',
  shu: 'しゅ',
  sho: 'しょ',
  she: 'しぇ',
  zya: 'じゃ',
  zyu: 'じゅ',
  zyo: 'じょ',
  ja: 'じゃ',
  ju: 'じゅ',
  jo: 'じょ',
  je: 'じぇ',
  jya: 'じゃ',
  jyu: 'じゅ',
  jyo: 'じょ',
  tya: 'ちゃ',
  tyu: 'ちゅ',
  tyo: 'ちょ',
  cha: 'ちゃ',
  chu: 'ちゅ',
  cho: 'ちょ',
  che: 'ちぇ',
  cya: 'ちゃ',
  cyu: 'ちゅ',
  cyo: 'ちょ',
  dya: 'ぢゃ',
  dyu: 'ぢゅ',
  dyo: 'ぢょ',
  nya: 'にゃ',
  nyu: 'にゅ',
  nyo: 'にょ',
  hya: 'ひゃ',
  hyu: 'ひゅ',
  hyo: 'ひょ',
  bya: 'びゃ',
  byu: 'びゅ',
  byo: 'びょ',
  pya: 'ぴゃ',
  pyu: 'ぴゅ',
  pyo: 'ぴょ',
  mya: 'みゃ',
  myu: 'みゅ',
  myo: 'みょ',
  rya: 'りゃ',
  ryu: 'りゅ',
  ryo: 'りょ',
  fa: 'ふぁ',
  fi: 'ふぃ',
  fe: 'ふぇ',
  fo: 'ふぉ',
  fyu: 'ふゅ',
  thi: 'てぃ',
  dhi: 'でぃ',
  thu: 'てゅ',
  dhu: 'でゅ',
  twu: 'とぅ',
  dwu: 'どぅ',
  tsa: 'つぁ',
  tsi: 'つぃ',
  tse: 'つぇ',
  tso: 'つぉ',
  wi: 'うぃ',
  we: 'うぇ',
  who: 'うぉ',
  xa: 'ぁ',
  xi: 'ぃ',
  xu: 'ぅ',
  xe: 'ぇ',
  xo: 'ぉ',
  la: 'ぁ',
  li: 'ぃ',
  lu: 'ぅ',
  le: 'ぇ',
  lo: 'ぉ',
  xya: 'ゃ',
  xyu: 'ゅ',
  xyo: 'ょ',
  lya: 'ゃ',
  lyu: 'ゅ',
  lyo: 'ょ',
  xtu: 'っ',
  ltu: 'っ',
  xtsu: 'っ',
  ltsu: 'っ',
  xwa: 'ゎ',
  lwa: 'ゎ',
  '-': 'ー',
  ',': '、',
  '.': '。',
  '?': '？',
  '!': '！',
  '[': '「',
  ']': '」',
  '~': '〜',
};

const KEYS = Object.keys(ROWS);
const MAX = Math.max(...KEYS.map((k) => k.length));
const VOWELS = 'aiueo';

export function toHiragana(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    out += c >= 0x30a1 && c <= 0x30f6 ? String.fromCodePoint(c - 0x60) : ch;
  }
  return out;
}

const SPELLING = new Map<string, string>();
for (const [romaji, kana] of Object.entries(ROWS)) {
  const hepburn = /^(shi|chi|tsu|fu|ji|sh[auoe]|ch[auoe]|j[auoe])$/.test(romaji);
  if (!/^[a-z-]+$/.test(romaji) || /^[xl]/.test(romaji)) continue;
  if (hepburn || !SPELLING.has(kana)) SPELLING.set(kana, romaji);
}

export function kanaToRomaji(word: string): string | undefined {
  const s = toHiragana(word);
  let out = '';
  let double = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === 'っ') {
      double = true;
      continue;
    }
    const two = i + 1 < s.length ? SPELLING.get(s.slice(i, i + 2)) : undefined;
    let r = two ?? SPELLING.get(s[i] ?? '');
    if (two) i++;
    // A plain "n" is ん except before a vowel or y, where it would start another kana.
    else if (s[i] === 'ん') r = /^[あいうえおやゆよ]/.test(s[i + 1] ?? '') ? undefined : 'n';
    if (!r || (double && !isConsonant(r[0] ?? ''))) return undefined;
    out += double ? (r[0] ?? '') + r : r;
    double = false;
  }
  return double ? undefined : out;
}

const isConsonant = (c: string) => /^[a-z]$/.test(c) && !VOWELS.includes(c);

export function romajiToKana(typed: string): { text: string; rest: string } {
  const s = typed.toLowerCase();
  let text = '';
  let i = 0;
  while (i < s.length) {
    const c = s[i] ?? '';
    const next = s[i + 1] ?? '';
    // Doubled consonant: small tsu (kk -> っk), except n.
    if (isConsonant(c) && c !== 'n' && c === next) {
      text += 'っ';
      i++;
      continue;
    }
    const after = s[i + 2] ?? '';
    const nBeforeKana = next === 'n' && after !== '' && (VOWELS.includes(after) || after === 'y');
    if (c === 'n' && isConsonant(next) && next !== 'y' && (next !== 'n' || nBeforeKana)) {
      text += 'ん';
      i++;
      continue;
    }
    let matched = '';
    for (let len = Math.min(MAX, s.length - i); len > 0; len--) {
      const part = s.slice(i, i + len);
      if (ROWS[part]) {
        matched = part;
        break;
      }
    }
    if (matched) {
      text += ROWS[matched];
      i += matched.length;
      continue;
    }
    const tail = s.slice(i);
    if (KEYS.some((k) => k.startsWith(tail))) {
      return { text, rest: tail };
    }
    // Not romaji: keep the character as typed (it will show as an error).
    text += typed[i];
    i++;
  }
  return { text, rest: '' };
}

export function romajiRestOk(rest: string, remaining: string): boolean {
  const target = toHiragana(remaining);
  const r = rest.toLowerCase();
  const produces = (t: string) =>
    KEYS.some((k) => {
      const kana = ROWS[k];
      return kana !== undefined && k.startsWith(r) && t.startsWith(kana);
    });
  // The first consonant of a doubled pair ("k" of "kka") already stands for っ.
  if (target.startsWith('っ') && isConsonant(r[0] ?? '') && produces(target.slice(1))) return true;
  return produces(target);
}
