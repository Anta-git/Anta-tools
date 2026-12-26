/**
 * Sorting algorithms written as generators.
 *
 * Each one sorts its array in place and yields a small record of every
 * operation it performs. They know nothing about React, timing or drawing.
 */
export type Op =
  | { kind: 'compare'; i: number; j: number }
  | { kind: 'swap'; i: number; j: number }
  | { kind: 'write'; i: number; value: number }
  /** The value at `i` is in its final position. */
  | { kind: 'settle'; i: number };

export type SortFn = (a: number[]) => Generator<Op, void>;

function* swap(a: number[], i: number, j: number): Generator<Op, void> {
  [a[i], a[j]] = [a[j], a[i]];
  yield { kind: 'swap', i, j };
}

function* bubbleSort(a: number[]): Generator<Op, void> {
  for (let end = a.length - 1; end > 0; end--) {
    let swapped = false;
    for (let j = 0; j < end; j++) {
      yield { kind: 'compare', i: j, j: j + 1 };
      if (a[j] > a[j + 1]) {
        yield* swap(a, j, j + 1);
        swapped = true;
      }
    }
    yield { kind: 'settle', i: end };
    if (!swapped) return; // a full pass without a swap means it's sorted
  }
}

function* insertionSort(a: number[]): Generator<Op, void> {
  for (let i = 1; i < a.length; i++) {
    for (let j = i; j > 0; j--) {
      yield { kind: 'compare', i: j - 1, j };
      if (a[j - 1] <= a[j]) break;
      yield* swap(a, j - 1, j);
    }
  }
}

function* siftDown(a: number[], start: number, size: number): Generator<Op, void> {
  let root = start;
  for (;;) {
    let largest = root;
    for (const child of [2 * root + 1, 2 * root + 2]) {
      if (child >= size) continue;
      yield { kind: 'compare', i: largest, j: child };
      if (a[child] > a[largest]) largest = child;
    }
    if (largest === root) return;
    yield* swap(a, root, largest);
    root = largest;
  }
}

function* heapSort(a: number[]): Generator<Op, void> {
  // Build a max-heap from the last parent upwards...
  for (let i = Math.floor(a.length / 2) - 1; i >= 0; i--) {
    yield* siftDown(a, i, a.length);
  }
  // ...then move the maximum to the end and repair the smaller heap.
  for (let end = a.length - 1; end > 0; end--) {
    yield* swap(a, 0, end);
    yield { kind: 'settle', i: end };
    yield* siftDown(a, 0, end);
  }
}

function* quickSort(a: number[], lo = 0, hi = a.length - 1): Generator<Op, void> {
  if (lo > hi) return;
  if (lo === hi) {
    yield { kind: 'settle', i: lo };
    return;
  }
  // Taking the middle element as pivot avoids the O(n²) case on sorted input.
  yield* swap(a, (lo + hi) >> 1, hi);
  let boundary = lo;
  for (let i = lo; i < hi; i++) {
    yield { kind: 'compare', i, j: hi };
    if (a[i] < a[hi]) {
      if (i !== boundary) yield* swap(a, i, boundary);
      boundary++;
    }
  }
  yield* swap(a, boundary, hi);
  yield { kind: 'settle', i: boundary };
  yield* quickSort(a, lo, boundary - 1);
  yield* quickSort(a, boundary + 1, hi);
}

function* mergeSort(a: number[], lo = 0, hi = a.length): Generator<Op, void> {
  if (hi - lo < 2) return;
  const mid = (lo + hi) >> 1;
  yield* mergeSort(a, lo, mid);
  yield* mergeSort(a, mid, hi);

  const left = a.slice(lo, mid);
  const right = a.slice(mid, hi);
  let l = 0;
  let r = 0;
  for (let k = lo; k < hi; k++) {
    let takeLeft = r >= right.length;
    if (l < left.length && r < right.length) {
      yield { kind: 'compare', i: lo + l, j: mid + r };
      takeLeft = left[l] <= right[r]; // <= keeps equal values in order (stable)
    }
    a[k] = takeLeft ? left[l++] : right[r++];
    yield { kind: 'write', i: k, value: a[k] };
  }
}

/**
 * Adding an algorithm means writing its generator and adding one entry here.
 *
 * `nsPerOp` is the average time of one comparison or write, measured on
 * shuffled data by scripts/measure-sort-cost.ts. It differs because some sorts
 * are harder for a processor to predict, and merge sort allocates arrays.
 */
export const algorithms = {
  bubble: { label: 'Bubble', average: 'O(n²)', worst: 'O(n²)', space: 'O(1)', nsPerOp: 2.4, sort: bubbleSort },
  insertion: { label: 'Insertion', average: 'O(n²)', worst: 'O(n²)', space: 'O(1)', nsPerOp: 0.9, sort: insertionSort },
  heap: { label: 'Heap', average: 'O(n log n)', worst: 'O(n log n)', space: 'O(1)', nsPerOp: 2.6, sort: heapSort },
  quick: { label: 'Quick', average: 'O(n log n)', worst: 'O(n²)', space: 'O(log n)', nsPerOp: 3.4, sort: (a) => quickSort(a) },
  merge: { label: 'Merge', average: 'O(n log n)', worst: 'O(n log n)', space: 'O(n)', nsPerOp: 9.3, sort: (a) => mergeSort(a) },
} as const satisfies Record<
  string,
  { label: string; average: string; worst: string; space: string; nsPerOp: number; sort: SortFn }
>;

export type AlgorithmKey = keyof typeof algorithms;
export const algorithmKeys = Object.keys(algorithms) as AlgorithmKey[];
