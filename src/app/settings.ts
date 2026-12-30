import { CODE_LANGUAGES, type CodeLanguage } from '../data/code-languages';
import type { InputMode } from '../engine/profiles';
import { DEFAULT_THEME, THEMES } from './themes';

export const SETTINGS_VERSION = 3;

const choice = <T extends string | number>(...values: T[]) => ({ kind: 'choice' as const, values });
const range = (min: number, max: number, step = 1) => ({ kind: 'range' as const, min, max, step });
const flag = { kind: 'flag' as const };
const text = (max: number) => ({ kind: 'text' as const, max });
const chars = (max: number) => ({ kind: 'chars' as const, max });

export const ACCENTS = [
  'auto',
  '#539bf5',
  '#57ab5a',
  '#e0823d',
  '#986ee2',
  '#e275ad',
  '#c69026',
  '#3fc1c9',
  '#e5534b',
];

export const SCHEMA = {
  // practice
  lang: text(16),
  layout: text(48),
  input: choice<InputMode>('native', 'romaji', 'pinyin', 'ime', 'xsystem'),
  list: text(16),
  mode: choice('words', 'time', 'quotes', 'books', 'custom', 'code'),
  code: choice(...(Object.keys(CODE_LANGUAGES) as CodeLanguage[])),
  count: range(5, 500),
  time: range(5, 600),
  punct: flag,
  nums: flag,
  // behavior
  unit: choice('cpm', 'wpm'),
  stopErr: choice('off', 'letter', 'word'),
  spaceFinish: flag,
  noBack: flag,
  pauseBlur: flag,
  warnCaps: flag,
  warnLayout: flag,
  // look
  theme: choice(...THEMES.map((t) => t.id)),
  accent: choice(...ACCENTS),
  live: choice('off', 'speed', 'full'),
  view: choice('rows', 'tape'),
  caret: choice('line', 'block', 'under', 'off'),
  smooth: choice('off', 'fast', 'slow'),
  fontSize: range(1, 3, 0.1),
  focus: flag,
  hideExtra: flag,
  anim: flag,
  keyboard: flag,
  // sound
  sound: choice('off', 'click', 'soft', 'type', 'pop'),
  errSound: flag,
  volume: range(0, 100),
  // lessons
  lessonOrder: choice('order', 'random'),
  lessonLength: choice(25, 50, 100),
  practiceKeys: chars(24),
  // goals
  dailyGoal: range(0, 240),
  streak: flag,
} as const;

type Spec = (typeof SCHEMA)[keyof typeof SCHEMA];
type ValueOf<S> = S extends { kind: 'choice'; values: readonly (infer V)[] }
  ? V
  : S extends { kind: 'flag' }
    ? boolean
    : S extends { kind: 'range' }
      ? number
      : string;
export type Settings = { -readonly [K in keyof typeof SCHEMA]: ValueOf<(typeof SCHEMA)[K]> };
export type SettingKey = keyof Settings;

export const DEFAULTS: Settings = {
  lang: '',
  layout: '',
  input: 'native',
  list: '',
  mode: 'time',
  code: 'python',
  count: 25,
  time: 30,
  punct: false,
  nums: false,
  unit: 'cpm',
  stopErr: 'off',
  spaceFinish: false,
  noBack: false,
  pauseBlur: true,
  warnCaps: true,
  warnLayout: true,
  theme: DEFAULT_THEME,
  accent: 'auto',
  live: 'off',
  view: 'rows',
  caret: 'line',
  smooth: 'fast',
  fontSize: 1.6,
  focus: true,
  hideExtra: false,
  anim: true,
  keyboard: true,
  sound: 'off',
  errSound: true,
  volume: 50,
  lessonOrder: 'order',
  lessonLength: 25,
  practiceKeys: '',
  dailyGoal: 10,
  streak: true,
};

function clean(spec: Spec, value: unknown, fallback: unknown): unknown {
  switch (spec.kind) {
    case 'flag':
      return typeof value === 'boolean' ? value : fallback;
    case 'choice':
      return (spec.values as readonly unknown[]).includes(value) ? value : fallback;
    case 'range': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
      const v = Math.min(spec.max, Math.max(spec.min, value));
      return Math.round(v / spec.step) * spec.step;
    }
    case 'text':
      return typeof value === 'string' && value.length <= spec.max && /^[\w-]*$/.test(value)
        ? value
        : fallback;
    case 'chars':
      return typeof value === 'string' && value.length <= spec.max && !/[\s\p{C}]/u.test(value)
        ? value
        : fallback;
  }
}

export function cleanSettings(raw: unknown): Settings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULTS } as Record<string, unknown>;
  for (const key of Object.keys(SCHEMA) as SettingKey[]) {
    out[key] = clean(SCHEMA[key], src[key], DEFAULTS[key]);
  }
  // Floating point steps: keep one decimal for the font size.
  out['fontSize'] = Math.round((out['fontSize'] as number) * 10) / 10;
  return out as Settings;
}
