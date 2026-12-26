import { useMemo, useState } from 'react';
import { lineColor, wordColor, type Tone } from './colors';
import { foldRows, type Row, type Side } from './textDiff';

function Cell({ side, tone, changed }: { side: Side | null; tone: Tone; changed: boolean }) {
  const background = !side ? 'bg-ground' : changed ? lineColor[tone] : '';
  return (
    <>
      <td className={`hidden select-none px-2 text-right align-top tabular-nums text-muted sm:table-cell ${background}`}>
        {side?.number}
      </td>
      <td className={`h-6 whitespace-pre-wrap px-2 align-top [overflow-wrap:anywhere] ${background}`}>
        {side?.segments.map((segment, i) => (
          <span key={i} className={segment.changed ? `rounded-[2px] ${wordColor[tone]}` : ''}>{segment.text}</span>
        ))}
      </td>
    </>
  );
}

/** The two texts lined up row by row, with long unchanged stretches folded. */
export default function DiffView({ rows }: { rows: Row[] }) {
  const sections = useMemo(() => foldRows(rows), [rows]);
  const [opened, setOpened] = useState<ReadonlySet<number>>(new Set());

  return (
    <div className="panel overflow-hidden">
      <table className="w-full table-fixed font-mono text-xs leading-6 sm:text-sm sm:leading-6">
        <colgroup>
          <col className="hidden w-12 sm:table-column" />
          <col />
          <col className="hidden w-12 sm:table-column" />
          <col />
        </colgroup>
        <thead className="sr-only">
          <tr>
            <th scope="col" colSpan={2}>Original</th>
            <th scope="col" colSpan={2}>Changed</th>
          </tr>
        </thead>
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
                    Show {section.rows.length.toLocaleString()} matching lines
                  </button>
                </td>
              </tr>
            ) : (
              section.rows.map((row, r) => (
                <tr key={r}>
                  <Cell side={row.left} tone="removed" changed={row.kind === 'change'} />
                  <Cell side={row.right} tone="added" changed={row.kind === 'change'} />
                </tr>
              ))
            )}
          </tbody>
        ))}
      </table>
    </div>
  );
}
