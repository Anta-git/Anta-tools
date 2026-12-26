/**
 * Shortest edit script between two sequences, after Eugene W. Myers,
 * "An O(ND) Difference Algorithm and Its Variations" (1986).
 *
 * Picture a grid with `a` along the top and `b` down the side. Moving right
 * deletes from `a`, moving down inserts from `b`, and a diagonal keeps an
 * element both share. The search finds the path from corner to corner with the
 * fewest non-diagonal moves by growing `d`, the number of edits allowed.
 */
export type Edit =
  | { kind: 'equal'; a: number; b: number }
  | { kind: 'delete'; a: number }
  | { kind: 'insert'; b: number };

/** Memory grows with the square of this, so very different inputs are cut off. */
const DEFAULT_MAX_EDITS = 2000;

/**
 * Edits that turn `a` into `b`, as indexes into each. If more than `maxEdits`
 * are needed, the differing middle is reported as one full replacement:
 * still correct, no longer the shortest.
 */
export function diff<T>(a: readonly T[], b: readonly T[], maxEdits = DEFAULT_MAX_EDITS): Edit[] {
  // Most real edits leave the start and end alone; skip those cheaply.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }

  const edits: Edit[] = [];
  for (let i = 0; i < start; i++) edits.push({ kind: 'equal', a: i, b: i });

  const middle = search(a.slice(start, endA), b.slice(start, endB), maxEdits);
  for (const edit of middle) {
    if (edit.kind === 'equal') edits.push({ kind: 'equal', a: edit.a + start, b: edit.b + start });
    else if (edit.kind === 'delete') edits.push({ kind: 'delete', a: edit.a + start });
    else edits.push({ kind: 'insert', b: edit.b + start });
  }

  for (let i = 0; endA + i < a.length; i++) edits.push({ kind: 'equal', a: endA + i, b: endB + i });
  return edits;
}

function replaceAll(n: number, m: number): Edit[] {
  return [
    ...Array.from({ length: n }, (_, a): Edit => ({ kind: 'delete', a })),
    ...Array.from({ length: m }, (_, b): Edit => ({ kind: 'insert', b })),
  ];
}

function search<T>(a: readonly T[], b: readonly T[], maxEdits: number): Edit[] {
  const n = a.length;
  const m = b.length;
  if (n === 0 || m === 0) return replaceAll(n, m);

  const limit = Math.min(n + m, maxEdits);
  // furthest[k + offset] is the largest x reached on diagonal k = x - y.
  const offset = limit + 1;
  const furthest = new Int32Array(2 * limit + 3);
  // rounds[d] holds diagonals -(d + 1) to d + 1 as they were before round d.
  const rounds: Int32Array[] = [];

  for (let d = 0; d <= limit; d++) {
    rounds.push(furthest.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && furthest[offset + k - 1] < furthest[offset + k + 1]);
      let x = down ? furthest[offset + k + 1] : furthest[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      furthest[offset + k] = x;
      if (x >= n && y >= m) return backtrack(rounds, n, m);
    }
  }
  return replaceAll(n, m);
}

/** Walk the saved rounds from the end corner back to the start. */
function backtrack(rounds: Int32Array[], n: number, m: number): Edit[] {
  const edits: Edit[] = [];
  let x = n;
  let y = m;

  for (let d = rounds.length - 1; d > 0; d--) {
    const at = (k: number) => rounds[d][k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const previousX = down ? at(k + 1) : at(k - 1);
    const previousY = previousX - (down ? k + 1 : k - 1);

    // Undo the diagonal run, then the single edit before it.
    const runStart = down ? previousX : previousX + 1;
    while (x > runStart) edits.push({ kind: 'equal', a: --x, b: --y });
    edits.push(down ? { kind: 'insert', b: previousY } : { kind: 'delete', a: previousX });
    x = previousX;
    y = previousY;
  }
  while (x > 0) edits.push({ kind: 'equal', a: --x, b: --y });

  return edits.reverse();
}
