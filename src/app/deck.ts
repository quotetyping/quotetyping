export const DECKS = 'texts';

export interface Deck {
  seed: number;
  n: number;
  count: number;
}

export type Decks = Record<string, Deck>;

export const SEEDS = 2 ** 31;

// mulberry32
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function shuffled(size: number, random: () => number): number[] {
  const list = Array.from({ length: size }, (_, i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j] as number, list[i] as number];
  }
  return list;
}

export function cardAt({ seed, n, count }: Deck, chunk: number): number {
  const random = seeded(seed);
  let left = n;
  for (const file of shuffled(Math.ceil(count / chunk), random)) {
    const start = file * chunk;
    const size = Math.min(chunk, count - start);
    const order = shuffled(size, random);
    if (left < size) return start + (order[left] ?? 0);
    left -= size;
  }
  return 0;
}

export function draw(
  deck: Deck | undefined,
  count: number,
  chunk: number,
  random = Math.random,
): { index: number; deck: Deck } {
  const going = deck?.count === count && deck.n < count;
  const now = going ? deck : { seed: Math.floor(random() * SEEDS), n: 0, count };
  return { index: cardAt(now, chunk), deck: { ...now, n: now.n + 1 } };
}
