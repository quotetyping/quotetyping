import type { Layout } from '../data/types';

const LETTER = /^\p{L}$/u;

export function layoutSwaps(chosen: Layout, others: readonly Layout[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const other of others) {
    if (other.id === chosen.id) continue;
    for (const [pos, levels] of Object.entries(chosen.keys)) {
      const theirs = other.keys[pos];
      if (!theirs) continue;
      for (const level of [0, 1]) {
        const a = levels[level] ?? '';
        const b = theirs[level] ?? '';
        if (a && b && a !== b && LETTER.test(a) && LETTER.test(b) && !out.has(a)) out.set(a, b);
      }
    }
  }
  return out;
}

export class SwapWatch {
  private count = 0;
  constructor(private readonly swaps: ReadonlyMap<string, string>) {}

  see(typed: string, want: string): boolean {
    if (typed !== want && this.swaps.get(want) === typed) this.count++;
    else if (typed === want && this.swaps.has(want)) this.count = 0;
    return this.count >= 2;
  }

  get suspected(): boolean {
    return this.count > 0;
  }
}
