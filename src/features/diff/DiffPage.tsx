import { useDeferredValue, useMemo, useState } from 'react';
import ProjectLayout from '../../components/ProjectLayout';
import DiffView from './DiffView';
import Editor, { type HighlightedLine } from './Editor';
import { sampleChanged, sampleOriginal } from './sample';
import { diffText, summarize, toRows, type Row, type Summary } from './textDiff';

/** One text's lines in order, for colouring its text box. */
const linesOf = (rows: Row[], side: 'left' | 'right'): HighlightedLine[] =>
  rows.flatMap((row) => {
    const line = row[side];
    return line ? [{ segments: line.segments, changed: row.kind === 'change' }] : [];
  });

function describe({ changed, added, removed }: Summary): string {
  const lines = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'line' : 'lines'}`;
  const parts = [
    changed > 0 && `${lines(changed)} changed`,
    added > 0 && `${lines(added)} added`,
    removed > 0 && `${lines(removed)} removed`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'No differences';
}

export default function DiffPage() {
  const [original, setOriginal] = useState(sampleOriginal);
  const [changed, setChanged] = useState(sampleChanged);
  const [ignoreSpacing, setIgnoreSpacing] = useState(false);

  // Typing stays responsive: React may finish the comparison a moment later.
  const deferredOriginal = useDeferredValue(original);
  const deferredChanged = useDeferredValue(changed);
  const rows = useMemo(
    () => toRows(diffText(deferredOriginal, deferredChanged, ignoreSpacing)),
    [deferredOriginal, deferredChanged, ignoreSpacing],
  );
  const empty = original === '' && changed === '';

  return (
    <ProjectLayout
      title="Text diff"
      summary="Paste two versions of a text to see what changed. Nothing gets uploaded."
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Editor label="Original" tone="removed" value={original} lines={linesOf(rows, 'left')} onChange={setOriginal} />
        <Editor label="Changed" tone="added" value={changed} lines={linesOf(rows, 'right')} onChange={setChanged} />
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <p className="font-semibold" role="status">{empty ? 'Paste something to compare' : describe(summarize(rows))}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={ignoreSpacing} onChange={(e) => { setIgnoreSpacing(e.target.checked); }} />
          Ignore spacing
        </label>
        <button
          type="button"
          disabled={empty}
          onClick={() => {
            setOriginal('');
            setChanged('');
          }}
          className="button sm:ml-auto"
        >
          Clear both
        </button>
      </div>

      {rows.length > 0 && (
        <>
          <h2 className="mb-3 mt-10 text-xl">Line by line</h2>
          <DiffView key={`${deferredOriginal}\0${deferredChanged}`} rows={rows} />
        </>
      )}
    </ProjectLayout>
  );
}
