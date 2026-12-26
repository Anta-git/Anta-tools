import { useMemo, useState } from 'react';
import { foldRows, type Row, type Side } from './textDiff';

export type Layout = 'split' | 'unified';

type Tone = 'equal' | 'removed' | 'added' | 'empty';

const background: Record<Tone, string> = {
  equal: '',
  removed: 'bg-removed',
  added: 'bg-added',
  empty: 'bg-ground',
};

function Code({ side, tone }: { side: Side | null; tone: Tone }) {
  const sign = { equal: ' ', empty: ' ', removed: '-', added: '+' }[tone];
  return (
    <td className={`whitespace-pre-wrap break-words px-2 align-top [overflow-wrap:anywhere] ${background[tone]}`}>
      {side && (
        <>
          <span className="select-none text-muted">{sign} </span>
          {side.segments.map(({ text, changed }, i) =>
            changed ? (
              <span key={i} className={`rounded-[2px] ${tone === 'removed' ? 'bg-removed-strong' : 'bg-added-strong'}`}>
                {text}
              </span>
            ) : (
              text
            ),
          )}
          {tone !== 'equal' && side.missingNewline && (
            <span className="select-none text-muted"> (no newline at end)</span>
          )}
        </>
      )}
    </td>
  );
}

function LineNumber({ value, tone }: { value?: number; tone: Tone }) {
  return (
    <td className={`w-10 select-none px-2 text-right align-top tabular-nums text-muted ${background[tone]}`}>
      {value}
    </td>
  );
}

function SplitRow({ row }: { row: Row }) {
  const left: Tone = row.kind === 'equal' ? 'equal' : row.left ? 'removed' : 'empty';
  const right: Tone = row.kind === 'equal' ? 'equal' : row.right ? 'added' : 'empty';
  return (
    <tr>
      <LineNumber value={row.left?.number} tone={left} />
      <Code side={row.left} tone={left} />
      <LineNumber value={row.right?.number} tone={right} />
      <Code side={row.right} tone={right} />
    </tr>
  );
}

function UnifiedLine({ left, right, tone }: { left?: Side | null; right?: Side | null; tone: Tone }) {
  return (
    <tr>
      <LineNumber value={left?.number} tone={tone} />
      <LineNumber value={right?.number} tone={tone} />
      <Code side={right ?? left ?? null} tone={tone} />
    </tr>
  );
}

/** Unified view lists a block's removed lines before its added ones. */
function UnifiedRows({ rows }: { rows: Row[] }) {
  const lines: React.ReactNode[] = [];
  let added: React.ReactNode[] = [];
  rows.forEach((row, i) => {
    if (row.kind === 'equal') {
      lines.push(...added, <UnifiedLine key={i} left={row.left} right={row.right} tone="equal" />);
      added = [];
      return;
    }
    if (row.left) lines.push(<UnifiedLine key={`${i.toString()}-`} left={row.left} tone="removed" />);
    if (row.right) added.push(<UnifiedLine key={`${i.toString()}+`} right={row.right} tone="added" />);
  });
  return [...lines, ...added];
}

export default function DiffView({ rows, layout }: { rows: Row[]; layout: Layout }) {
  const sections = useMemo(() => foldRows(rows), [rows]);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());

  return (
    <div className="panel overflow-x-auto">
      <table className={`w-full table-fixed font-mono text-[13px] leading-6 ${layout === 'split' ? 'min-w-3xl' : ''}`}>
        <colgroup>
          <col className="w-11" />
          {layout === 'split' ? <col /> : <col className="w-11" />}
          {layout === 'split' && <col className="w-11" />}
          <col />
        </colgroup>
        {sections.map((section, i) => (
          <tbody key={i}>
            {section.folded && !opened.has(i) ? (
              <tr>
                <td colSpan={4} className="border-y border-line bg-ground p-0">
                  <button
                    type="button"
                    onClick={() => { setOpened(new Set([...opened, i])); }}
                    className="w-full px-3 py-1 text-left font-sans text-muted hover:text-ink"
                  >
                    Show {section.rows.length.toLocaleString()} unchanged lines
                  </button>
                </td>
              </tr>
            ) : layout === 'split' ? (
              section.rows.map((row, r) => <SplitRow key={r} row={row} />)
            ) : (
              <UnifiedRows rows={section.rows} />
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}
