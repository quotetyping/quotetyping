import type { Word } from '../engine/session';

export const GAMES = 'games';

export interface Score {
  score: number;
  words: number;
  at: number;
}

export interface Ghost {
  times: number[];
  at: number;
}

export interface Track {
  words: Word[];
  ghost?: Ghost;
}

export interface Games {
  falling: Record<string, Score>;
  race: Record<string, Track>;
}

export const noGames = (): Games => ({ falling: {}, race: {} });

export const ghostTime = (g: Ghost): number => g.times.at(-1) ?? 0;

export function ghostAt(g: Ghost, t: number): number {
  const i = g.times.findIndex((end) => end > t);
  if (i < 0) return g.times.length;
  const start = g.times[i - 1] ?? 0;
  return i + Math.max(0, t - start) / ((g.times[i] ?? 0) - start);
}

export const fasterGhost = (old: Ghost | undefined, run: Ghost): Ghost =>
  old && ghostTime(old) <= ghostTime(run) ? old : run;

export const sameText = (a: Track, b: Track): boolean =>
  a.words.length === b.words.length &&
  a.words.every((w, i) => w.text === b.words[i]?.text && w.reading === b.words[i]?.reading);

export function mergeGames(mine: Games, theirs: Games): Games {
  const out: Games = { falling: { ...mine.falling }, race: { ...mine.race } };
  for (const [lang, s] of Object.entries(theirs.falling)) {
    const m = out.falling[lang];
    if (!m || s.score > m.score) out.falling[lang] = s;
  }
  for (const [key, t] of Object.entries(theirs.race)) {
    const m = out.race[key];
    if (!m) out.race[key] = t;
    else if (t.ghost && sameText(m, t))
      out.race[key] = { ...m, ghost: fasterGhost(m.ghost, t.ghost) };
  }
  return out;
}
