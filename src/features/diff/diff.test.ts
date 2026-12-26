import { describe, expect, it } from 'vitest';
import { seededRandom } from '../sorting/inputs';
import { diff, type Edit } from './myers';
import { toPatch } from './patch';
import { diffText, diffWords, foldRows, splitLines, toRows } from './textDiff';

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
  it('counts a missing newline at the end as a change', () => {
    expect(splitLines('a\nb')).toEqual(['a\n', 'b']);
    expect(diffText('a\nb', 'a\nb\n')).toMatchObject({ added: 1, removed: 1 });
  });

  it('can ignore whitespace', () => {
    expect(diffText('if (x) {\n  y\n', 'if  (x) {\n\ty\n', true)).toMatchObject({ added: 0, removed: 0 });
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

/** Apply a unified patch strictly: positions, counts and context must all match. */
function applyPatch(before: string, patch: string): string {
  if (patch === '') return before;
  const source = splitLines(before);
  const lines = splitLines(patch).slice(2);
  const output: string[] = [];
  let at = 0;
  for (let i = 0; i < lines.length; ) {
    const header = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@/.exec(lines[i++]);
    if (!header) throw new Error('Expected a hunk header');
    const [startA, countA, startB, countB] = header.slice(1).map(Number);
    const begin = countA === 0 ? startA : startA - 1;
    while (at < begin) output.push(source[at++]);
    expect(output).toHaveLength(countB === 0 ? startB : startB - 1);

    let usedA = 0;
    let usedB = 0;
    while (usedA < countA || usedB < countB) {
      const sign = lines[i][0];
      let text = lines[i++].slice(1);
      if (lines[i]?.startsWith('\\')) {
        text = text.slice(0, -1);
        i++;
      }
      if (sign !== '+') {
        expect(source[at++]).toBe(text);
        usedA++;
      }
      if (sign !== '-') {
        output.push(text);
        usedB++;
      }
    }
  }
  return output.concat(source.slice(at)).join('');
}

describe('toPatch', () => {
  it('produces patches that turn the first text into the second', () => {
    const text = () => randomText('abc', 40).join('\n') + (random() < 0.5 ? '\n' : '');
    for (let run = 0; run < 500; run++) {
      const before = text();
      const after = text();
      expect(applyPatch(before, toPatch(diffText(before, after)))).toBe(after);
    }
  });

  it('is empty when nothing changed', () => {
    expect(toPatch(diffText('same\n', 'same\n'))).toBe('');
  });
});
