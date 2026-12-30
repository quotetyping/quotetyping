import type { KeyStat } from '../engine/session';
import type { ResultRecord } from './store';

export function dayKey(at: number): string {
  const d = new Date(at);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function previousDay(at: number): number {
  const d = new Date(at);
  d.setDate(d.getDate() - 1);
  d.setHours(12, 0, 0, 0);
  return d.getTime();
}

export function secondsPerDay(results: readonly ResultRecord[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const r of results) days.set(dayKey(r.at), (days.get(dayKey(r.at)) ?? 0) + r.seconds);
  return days;
}

export function streak(results: readonly ResultRecord[], goalMinutes: number, now = Date.now()) {
  const days = secondsPerDay(results);
  const done = (at: number) => (days.get(dayKey(at)) ?? 0) >= Math.max(1, goalMinutes * 60);
  let at = now;
  if (!done(at)) at = previousDay(at);
  let n = 0;
  while (done(at)) {
    n++;
    at = previousDay(at);
  }
  return n;
}

export function minutesToday(results: readonly ResultRecord[], now = Date.now()): number {
  return Math.floor((secondsPerDay(results).get(dayKey(now)) ?? 0) / 60);
}

export interface Summary {
  tests: number;
  seconds: number;
  recentCpm: number;
  recentAccuracy: number;
  bestCpm: number;
}

export function summary(results: readonly ResultRecord[]): Summary {
  const recent = results.slice(0, 10);
  const mean = (f: (r: ResultRecord) => number) =>
    recent.length ? recent.reduce((s, r) => s + f(r), 0) / recent.length : 0;
  return {
    tests: results.length,
    seconds: results.reduce((s, r) => s + r.seconds, 0),
    recentCpm: mean((r) => r.cpm),
    recentAccuracy: mean((r) => r.accuracy),
    bestCpm: results.reduce((m, r) => Math.max(m, r.cpm), 0),
  };
}

export function errorRate(s: KeyStat | undefined, minPresses = 5): number | undefined {
  if (!s || s.n < minPresses) return undefined;
  return s.e / s.n;
}

export interface TrendPoint {
  cpm: number;
  accuracy: number;
}

const MANY_TESTS = 50;
const MIN_DAYS = 7;

export function trend(results: readonly ResultRecord[]): { byDay: boolean; points: TrendPoint[] } {
  if (results.length > MANY_TESTS) {
    const days = new Map<string, ResultRecord[]>();
    for (const r of results) {
      const day = days.get(dayKey(r.at));
      if (day) day.push(r);
      else days.set(dayKey(r.at), [r]);
    }
    if (days.size >= MIN_DAYS) {
      const mean = (list: ResultRecord[], f: (r: ResultRecord) => number) =>
        list.reduce((s, r) => s + f(r), 0) / list.length;
      return {
        byDay: true,
        points: [...days.values()].map((list) => ({
          cpm: mean(list, (r) => r.cpm),
          accuracy: mean(list, (r) => r.accuracy),
        })),
      };
    }
  }
  return { byDay: false, points: [...results] };
}

export function trendSvg(results: readonly TrendPoint[], per = 1, limit = 100): string {
  const runs = results.slice(0, limit).reverse();
  if (runs.length < 2) return '';
  const W = 600;
  const H = 120;
  const max = Math.max(10, ...runs.map((r) => r.cpm / per));
  const x = (i: number) => ((i / (runs.length - 1)) * W).toFixed(1);
  const speed = runs.map((r, i) => `${x(i)},${(H - (r.cpm / per / max) * H).toFixed(1)}`);
  const acc = runs.map((r, i) => `${x(i)},${(H - (r.accuracy / 100) * H).toFixed(1)}`);
  return (
    `<svg class="result-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">` +
    `<polyline class="raw" points="${acc.join(' ')}"></polyline>` +
    `<polyline class="net" points="${speed.join(' ')}"></polyline></svg>`
  );
}
