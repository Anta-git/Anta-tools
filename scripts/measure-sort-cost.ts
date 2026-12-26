/**
 * Measures how long one comparison or array write takes in each sort, for the
 * `nsPerOp` values in src/features/sorting/algorithms.ts.
 *
 *   node scripts/measure-sort-cost.ts
 *
 * The page's sorts are generators that stop at every step, which costs far more
 * than the sorting. These are the same sorts without the stops.
 */
import { algorithms, type AlgorithmKey } from '../src/features/sorting/algorithms.ts';

const SIZES = [24, 48, 80, 120];
const INPUTS = 400;
const REPEATS = 40;
const ROUNDS = 7;

function swap(a: number[], i: number, j: number) {
  const value = a[i];
  a[i] = a[j];
  a[j] = value;
}

function siftDown(a: number[], start: number, size: number) {
  let root = start;
  for (;;) {
    let largest = root;
    const left = 2 * root + 1;
    if (left < size && a[left] > a[largest]) largest = left;
    if (left + 1 < size && a[left + 1] > a[largest]) largest = left + 1;
    if (largest === root) return;
    swap(a, root, largest);
    root = largest;
  }
}

function quick(a: number[], lo: number, hi: number) {
  if (lo >= hi) return;
  swap(a, (lo + hi) >> 1, hi);
  let boundary = lo;
  for (let i = lo; i < hi; i++) {
    if (a[i] < a[hi]) {
      if (i !== boundary) swap(a, i, boundary);
      boundary++;
    }
  }
  swap(a, boundary, hi);
  quick(a, lo, boundary - 1);
  quick(a, boundary + 1, hi);
}

function merge(a: number[], lo: number, hi: number) {
  if (hi - lo < 2) return;
  const mid = (lo + hi) >> 1;
  merge(a, lo, mid);
  merge(a, mid, hi);
  const left = a.slice(lo, mid);
  const right = a.slice(mid, hi);
  let l = 0;
  let r = 0;
  for (let k = lo; k < hi; k++) {
    a[k] = r >= right.length || (l < left.length && left[l] <= right[r]) ? left[l++] : right[r++];
  }
}

const plain: Record<AlgorithmKey, (a: number[]) => void> = {
  bubble(a) {
    for (let end = a.length - 1; end > 0; end--) {
      let swapped = false;
      for (let j = 0; j < end; j++) {
        if (a[j] > a[j + 1]) {
          swap(a, j, j + 1);
          swapped = true;
        }
      }
      if (!swapped) return;
    }
  },
  insertion(a) {
    for (let i = 1; i < a.length; i++) {
      for (let j = i; j > 0 && a[j - 1] > a[j]; j--) swap(a, j - 1, j);
    }
  },
  heap(a) {
    for (let i = Math.floor(a.length / 2) - 1; i >= 0; i--) siftDown(a, i, a.length);
    for (let end = a.length - 1; end > 0; end--) {
      swap(a, 0, end);
      siftDown(a, 0, end);
    }
  },
  quick: (a) => { quick(a, 0, a.length - 1); },
  merge: (a) => { merge(a, 0, a.length); },
};

function countOps(key: AlgorithmKey, input: number[]): number {
  let ops = 0;
  for (const op of algorithms[key].sort([...input])) {
    if (op.kind === 'swap') ops += 2;
    else if (op.kind !== 'settle') ops++;
  }
  return ops;
}

for (const key of Object.keys(algorithms) as AlgorithmKey[]) {
  const results = SIZES.map((size) => {
    const inputs = Array.from({ length: INPUTS }, () =>
      Array.from({ length: size }, () => Math.floor(Math.random() * size)),
    );
    const ops = inputs.reduce((sum, input) => sum + countOps(key, input), 0) * REPEATS;
    // The median round, so warm-up and interruptions don't count.
    const rounds = Array.from({ length: ROUNDS }, () => {
      const copies = Array.from({ length: REPEATS }, () => inputs.map((input) => [...input])).flat();
      const start = performance.now();
      for (const copy of copies) plain[key](copy);
      return ((performance.now() - start) * 1e6) / ops;
    }).sort((a, b) => a - b);
    return rounds[Math.floor(ROUNDS / 2)];
  });
  const mean = results.reduce((sum, value) => sum + value, 0) / results.length;
  console.log(key.padEnd(10), results.map((r) => r.toFixed(2)).join('  '), ' mean', mean.toFixed(1), 'ns');
}
