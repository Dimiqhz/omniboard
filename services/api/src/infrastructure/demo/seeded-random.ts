const UINT32 = 0x1_0000_0000;
const UUID_HEX_DIGITS = 32;
const HEX_BASE = 16;
const UUID_VARIANTS = '89ab';

/** Deterministic random source: the same seed gives the same sequence on every machine. */
export interface SeededRandom {
  /** A number in `[0, 1)`. */
  next(): number;
  /** An integer in `[min, max]`. */
  int(min: number, max: number): number;
  /** True with probability `probability`. */
  chance(probability: number): boolean;
  pick<Item>(items: readonly Item[]): Item;
  /** A copy of `items` in random order (Fisher–Yates). */
  shuffle<Item>(items: readonly Item[]): Item[];
  /** A version 4 UUID drawn from the sequence. */
  uuid(): string;
}

/**
 * Creates a mulberry32 generator (32 bits of state), identical in every JavaScript engine and
 * intended for demo data.
 */
export function createSeededRandom(seed: number): SeededRandom {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  const pick = <Item>(items: readonly Item[]): Item => {
    const item = items[int(0, items.length - 1)];
    if (item === undefined) throw new RangeError('Cannot pick from an empty list.');
    return item;
  };
  return {
    next,
    int,
    chance: (probability) => next() < probability,
    pick,
    shuffle: <Item>(items: readonly Item[]): Item[] => {
      const copy = [...items];
      for (let index = copy.length - 1; index > 0; index -= 1) {
        const other = int(0, index);
        [copy[index], copy[other]] = [copy[other] as Item, copy[index] as Item];
      }
      return copy;
    },
    uuid: () => {
      const hex = Array.from({ length: UUID_HEX_DIGITS }, () =>
        int(0, HEX_BASE - 1).toString(HEX_BASE),
      );
      hex[12] = '4';
      hex[16] = UUID_VARIANTS.charAt(int(0, UUID_VARIANTS.length - 1));
      const joined = hex.join('');
      return `${joined.slice(0, 8)}-${joined.slice(8, 12)}-${joined.slice(12, 16)}-${joined.slice(16, 20)}-${joined.slice(20)}`;
    },
  };
}
