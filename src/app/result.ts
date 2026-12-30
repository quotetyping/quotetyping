import type { KeyStat, Sample } from '../engine/session';
import { seconds } from '../i18n';
import type { Store } from './store';

export interface BestRun {
  cpm: number;
  accuracy: number;
  at: number;
}
export type Records = Record<string, BestRun>;

export const RECORDS = 'records';
const MIN_KEYS = 10;

export interface RecordKeyInput {
  lang: string;
  mode: string;
  length: number;
  punct: boolean;
  nums: boolean;
  code?: string;
  list?: string;
}

export function recordKey(k: RecordKeyInput): string {
  if (k.mode === 'code') return `code/${k.code ?? 'python'}`;
  if (k.mode === 'words' || k.mode === 'time') {
    const flags = (k.punct ? 'p' : '') + (k.nums ? 'n' : '');
    const lang = k.list ? `${k.lang}:${k.list}` : k.lang;
    return `${lang}/${k.mode}/${k.length}${flags ? `/${flags}` : ''}`;
  }
  return `${k.lang}/${k.mode}`;
}

export interface RecordCheck {
  previous?: BestRun;
  isNew: boolean;
}

export async function checkRecord(
  store: Store,
  key: string,
  run: { cpm: number; accuracy: number; keys: number },
  now = Date.now(),
): Promise<RecordCheck> {
  const all = (await store.get<Records>(RECORDS)) ?? {};
  const previous = all[key];
  if (run.keys < MIN_KEYS) return previous ? { previous, isNew: false } : { isNew: false };
  const isNew = !previous || Math.round(run.cpm) > previous.cpm;
  if (isNew) {
    all[key] = { cpm: Math.round(run.cpm), accuracy: run.accuracy, at: now };
    await store.set(RECORDS, all);
  }
  return previous ? { previous, isNew } : { isNew };
}

export function chartSvg(samples: readonly Sample[], per: number, locale: string): string {
  if (samples.length < 2) return '';
  const W = 600;
  const H = 120;
  const max = Math.max(10, ...samples.map(([raw, , net]) => Math.max(raw, net) / per));
  const x = (i: number) => ((i / (samples.length - 1)) * W).toFixed(1);
  const y = (v: number) => (H - (v / per / max) * H).toFixed(1);
  const line = (j: 0 | 2) => samples.map((s, i) => `${x(i)},${y(s[j])}`).join(' ');
  const dots = samples
    .map((s, i) => (s[1] ? `<path class="dot" d="M${x(i)} ${y(s[0])}h.01"></path>` : ''))
    .join('');
  return (
    `<svg class="result-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    `<polyline class="raw" points="${line(0)}"></polyline>` +
    `<polyline class="net" points="${line(2)}"></polyline>${dots}</svg>` +
    `<div class="chart-axis"><span>${seconds(locale, 1)}</span><span>${seconds(locale, samples.length)}</span></div>`
  );
}

export function worstKeys(stats: Record<string, KeyStat>, limit = 5): [string, number][] {
  return Object.entries(stats)
    .filter(([, s]) => s.e > 0)
    .sort((a, b) => b[1].e - a[1].e || b[1].e / b[1].n - a[1].e / a[1].n)
    .slice(0, limit)
    .map(([k, s]) => [k, s.e]);
}

export const keyLabel = (k: string, names: { space: string; enter: string }) =>
  k === ' ' ? names.space : k === '\n' ? names.enter : k;
