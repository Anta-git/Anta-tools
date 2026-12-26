/** Line-by-line text comparison built on the generic diff. */
import { diff, type Edit } from './myers';

export interface Segment {
  text: string;
  changed: boolean;
}

export interface Side {
  /** Line number, starting at 1. */
  number: number;
  segments: Segment[];
}

export type Row =
  | { kind: 'equal'; left: Side; right: Side }
  | { kind: 'change'; left: Side | null; right: Side | null };

export interface TextDiff {
  a: string[];
  b: string[];
  edits: Edit[];
}

/** A newline at the very end finishes the last line; it doesn't start another. */
export const splitLines = (text: string): string[] =>
  text === '' ? [] : text.replace(/\n$/, '').split('\n');

const collapseWhitespace = (line: string) => line.trim().replace(/\s+/g, ' ');

export function diffText(before: string, after: string, ignoreWhitespace = false): TextDiff {
  const a = splitLines(before);
  const b = splitLines(after);
  const edits = ignoreWhitespace
    ? diff(a.map(collapseWhitespace), b.map(collapseWhitespace))
    : diff(a, b);
  return { a, b, edits };
}

/** Words, runs of spaces and single punctuation marks. */
const tokenize = (line: string): string[] => line.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) ?? [];

/** Below this share of common text, marking words inside a line is just noise. */
const MIN_SIMILARITY = 0.4;

function pushSegment(segments: Segment[], text: string, changed: boolean) {
  const last = segments.at(-1);
  if (last?.changed === changed) last.text += text;
  else segments.push({ text, changed });
}

/** Mark the words that differ between two versions of a line. */
export function diffWords(before: string, after: string): [Segment[], Segment[]] {
  const a = tokenize(before);
  const b = tokenize(after);
  const left: Segment[] = [];
  const right: Segment[] = [];
  let common = 0;

  for (const edit of diff(a, b)) {
    if (edit.kind === 'equal') {
      common += a[edit.a].trim().length;
      pushSegment(left, a[edit.a], false);
      pushSegment(right, b[edit.b], false);
    } else if (edit.kind === 'delete') {
      pushSegment(left, a[edit.a], true);
    } else {
      pushSegment(right, b[edit.b], true);
    }
  }

  const longest = Math.max(before.replace(/\s/g, '').length, after.replace(/\s/g, '').length);
  if (common < longest * MIN_SIMILARITY) {
    return [[{ text: before, changed: false }], [{ text: after, changed: false }]];
  }
  return [left, right];
}

/** Pair edits up into rows for display. */
export function toRows({ a, b, edits }: TextDiff): Row[] {
  const side = (lines: string[], index: number, segments?: Segment[]): Side => ({
    number: index + 1,
    segments: segments ?? [{ text: lines[index], changed: false }],
  });

  const rows: Row[] = [];
  let deleted: number[] = [];
  let inserted: number[] = [];

  // Within a block of changes, the nth removed line sits beside the nth added.
  const flush = () => {
    for (let i = 0; i < Math.max(deleted.length, inserted.length); i++) {
      if (i < deleted.length && i < inserted.length) {
        const [left, right] = diffWords(a[deleted[i]], b[inserted[i]]);
        rows.push({ kind: 'change', left: side(a, deleted[i], left), right: side(b, inserted[i], right) });
      } else {
        rows.push({
          kind: 'change',
          left: i < deleted.length ? side(a, deleted[i]) : null,
          right: i < inserted.length ? side(b, inserted[i]) : null,
        });
      }
    }
    deleted = [];
    inserted = [];
  };

  for (const edit of edits) {
    if (edit.kind === 'delete') deleted.push(edit.a);
    else if (edit.kind === 'insert') inserted.push(edit.b);
    else {
      flush();
      rows.push({ kind: 'equal', left: side(a, edit.a), right: side(b, edit.b) });
    }
  }
  flush();
  return rows;
}

export interface Summary {
  changed: number;
  added: number;
  removed: number;
}

export function summarize(rows: Row[]): Summary {
  const summary = { changed: 0, added: 0, removed: 0 };
  for (const row of rows) {
    if (row.kind === 'equal') continue;
    if (row.left && row.right) summary.changed++;
    else if (row.right) summary.added++;
    else summary.removed++;
  }
  return summary;
}

export interface Section {
  /** Long unchanged stretches start out folded. */
  folded: boolean;
  rows: Row[];
}

/** Keep `context` unchanged rows around each change and fold the rest. */
export function foldRows(rows: Row[], context = 3): Section[] {
  const visible = rows.map(() => false);
  rows.forEach((row, i) => {
    if (row.kind === 'change') visible.fill(true, Math.max(0, i - context), i + context + 1);
  });

  const sections: Section[] = [];
  rows.forEach((row, i) => {
    const last = sections.at(-1);
    if (last?.folded === !visible[i]) last.rows.push(row);
    else sections.push({ folded: !visible[i], rows: [row] });
  });
  // Folding a line or two would hide less than the control it adds.
  return sections.map((s) => (s.folded && s.rows.length < 3 ? { ...s, folded: false } : s));
}
