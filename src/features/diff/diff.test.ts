import { describe, expect, it } from 'vitest';
import { seededRandom } from '../sorting/inputs';
import { diff, type Edit } from './myers';
import { diffText, diffWords, foldRows, splitLines, summarize, toRows } from './textDiff';

function applyEdits<T>(edits: Edit[], a: T[], b: T[]): { from: T[]; to: T[] } {
  return {
    from: edits.flatMap((e) => (e.kind === 'insert' ? [] : [a[e.a]])),
    to: edits.flatMap((e) => (e.kind === 'insert' ? [b[e.b]] : e.kind === 'equal' ? [a[e.a]] : [])),
  };
}

/** Longest common subsequence length by the textbook table. */
function lcsLength<T>(a: T[], b: T[]): number {
  let row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const next = [0];
    b.forEach((y, j) => next.push(x === y ? row[j] + 1 : Math.max(row[j + 1], next[j])));
    row = next;
  }
  return row[b.length];
}

const random = seededRandom(42);
const randomText = (alphabet: string, maxLength: number) =>
  Array.from({ length: Math.floor(random() * maxLength) }, () => alphabet[Math.floor(random() * alphabet.length)]);

describe('diff', () => {
  it('always rebuilds both inputs, with the fewest possible edits', () => {
    for (let run = 0; run < 1000; run++) {
      const a = randomText('abcd', 25);
      const b = randomText('abcd', 25);
      const edits = diff(a, b);
      expect(applyEdits(edits, a, b)).toEqual({ from: a, to: b });
      expect(edits.filter((e) => e.kind !== 'equal')).toHaveLength(a.length + b.length - 2 * lcsLength(a, b));
    }
  });

  it('stays correct when it gives up on the shortest result', () => {
    const a = Array.from('xabcdefy');
    const b = Array.from('xfedcbay');
    const edits = diff(a, b, 2);
    expect(applyEdits(edits, a, b)).toEqual({ from: a, to: b });
  });
});

describe('text diff', () => {
  it('treats a newline at the end as part of the last line', () => {
    expect(splitLines('a\nb\n')).toEqual(['a', 'b']);
    expect(splitLines('a\n\n')).toEqual(['a', '']);
    expect(splitLines('')).toEqual([]);
  });

  it('counts changed, added and removed lines', () => {
    const count = (a: string, b: string, ignore = false) => summarize(toRows(diffText(a, b, ignore)));
    expect(count('one\ntwo\nthree', 'one\n2\nthree\nfour')).toEqual({ changed: 1, added: 1, removed: 0 });
    expect(count('one\ntwo', 'two')).toEqual({ changed: 0, added: 0, removed: 1 });
    expect(count('if (x) {\n  y', 'if  (x) {\n\ty', true)).toEqual({ changed: 0, added: 0, removed: 0 });
  });

  it('marks only the words that changed', () => {
    const [left, right] = diffWords('const total = 1;', 'const count = 1;');
    expect(left.filter((s) => s.changed)).toEqual([{ text: 'total', changed: true }]);
    expect(right.filter((s) => s.changed)).toEqual([{ text: 'count', changed: true }]);
  });

  it('folds unchanged lines away from a change', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `line ${i.toString()}\n`);
    const after = lines.with(15, 'changed\n');
    const sections = foldRows(toRows(diffText(lines.join(''), after.join(''))));
    expect(sections.map((s) => [s.folded, s.rows.length])).toEqual([[true, 12], [false, 7], [true, 11]]);
  });
});
