/** Small seeded generator (mulberry32), so an input can be reproduced exactly. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export const inputShapes = {
  shuffled: 'Shuffled',
  nearly: 'Nearly sorted',
  reversed: 'Reversed',
  few: 'Few distinct values',
} as const;

export type InputShape = keyof typeof inputShapes;

/** Build `size` values between 1 and `size` in the requested arrangement. */
export function makeInput(shape: InputShape, size: number, seed: number): number[] {
  const random = seededRandom(seed);
  const values = Array.from({ length: size }, (_, i) => i + 1);
  const swapRandom = (i: number, j: number) => {
    [values[i], values[j]] = [values[j], values[i]];
  };

  switch (shape) {
    case 'reversed':
      return values.reverse();
    case 'nearly':
      for (let n = 0; n < Math.ceil(size / 10); n++) {
        const i = Math.floor(random() * (size - 1));
        swapRandom(i, Math.min(size - 1, i + 1 + Math.floor(random() * 3)));
      }
      return values;
    case 'few':
      return values.map(() => Math.ceil(random() * 4) * Math.max(1, Math.floor(size / 4)));
    case 'shuffled':
      for (let i = size - 1; i > 0; i--) swapRandom(i, Math.floor(random() * (i + 1)));
      return values;
  }
}
