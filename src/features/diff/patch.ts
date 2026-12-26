import type { TextDiff } from './textDiff';

/** Write a diff in the unified format that `git apply` and `patch` accept. */
export function toPatch({ a, b, edits }: TextDiff, name = 'file.txt', context = 3): string {
  // Group edits into hunks: changes closer than two contexts share one.
  const hunks: { start: number; end: number }[] = [];
  edits.forEach((edit, i) => {
    if (edit.kind === 'equal') return;
    const start = Math.max(0, i - context);
    const end = Math.min(edits.length, i + context + 1);
    const last = hunks.at(-1);
    if (last && start <= last.end) last.end = end;
    else hunks.push({ start, end });
  });
  if (hunks.length === 0) return '';

  let output = `--- a/${name}\n+++ b/${name}\n`;
  let position = 0;
  let lineA = 0; // lines of each file before the current hunk
  let lineB = 0;

  for (const { start, end } of hunks) {
    for (; position < start; position++) {
      // Only unchanged lines sit between hunks.
      lineA++;
      lineB++;
    }

    let countA = 0;
    let countB = 0;
    let body = '';
    for (; position < end; position++) {
      const edit = edits[position];
      const [sign, line] =
        edit.kind === 'insert' ? ['+', b[edit.b]] : [edit.kind === 'delete' ? '-' : ' ', a[edit.a]];
      if (edit.kind !== 'insert') countA++;
      if (edit.kind !== 'delete') countB++;
      body += line.endsWith('\n') ? sign + line : `${sign}${line}\n\\ No newline at end of file\n`;
    }

    // An empty range names the line before it, so it isn't shifted by one.
    const range = (before: number, count: number) =>
      `${(count === 0 ? before : before + 1).toString()},${count.toString()}`;
    output += `@@ -${range(lineA, countA)} +${range(lineB, countB)} @@\n${body}`;
    lineA += countA;
    lineB += countB;
  }
  return output;
}
