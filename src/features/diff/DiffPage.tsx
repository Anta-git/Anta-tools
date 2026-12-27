import { useDeferredValue, useMemo, useState } from 'react';
import HowItWorks from '../../components/HowItWorks';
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

      <HowItWorks>
        <p>
          The comparison is Eugene Myers’s 1986 algorithm, which is also Git’s default. It looks for the fewest lines
          you’d have to delete and insert to turn the first text into the second. Changed lines are then paired up, and
          the same algorithm runs again on the words inside each pair. If a pair has less than 40% of its text in
          common, only the lines are coloured, because marking nearly every word doesn’t help anyone.
        </p>
        <p>
          Memory use grows with the square of the number of differences, so the search stops at 2,000. Past that,
          everything between the first and last difference is shown as replaced.
        </p>
        <p>
          A text box can’t colour parts of its own text. The highlights are on a second copy of the text, lined up
          exactly behind the one you type in.
        </p>
      </HowItWorks>
    </ProjectLayout>
  );
}
