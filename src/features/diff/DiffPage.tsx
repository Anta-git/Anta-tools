import { useDeferredValue, useMemo, useState } from 'react';
import ProjectLayout from '../../components/ProjectLayout';
import DiffView, { type Layout } from './DiffView';
import { toPatch } from './patch';
import { sampleAfter, sampleBefore } from './sample';
import { diffText, toRows } from './textDiff';

const notes = [
  {
    heading: 'The algorithm',
    body: (
      <>
        This is Myers’ O(ND) algorithm, the default in Git, written from{' '}
        <a className="link" href="https://doi.org/10.1007/BF01840446">the 1986 paper</a>. Its cost grows
        with the number of differences, so a small edit in a big file is quick.
      </>
    ),
  },
  {
    heading: 'Lines, then words',
    body: 'Lines are compared first. When a removed line sits beside an added one, the same function runs again on their words to mark what changed. If the two lines share too little, the word marks are dropped because they only add noise.',
  },
  {
    heading: 'A known limit',
    body: 'Finding the shortest result takes memory that grows with the square of the number of changes. Past 2,000 changed lines the tool stops searching and shows the differing part as one replacement, which is correct but not the shortest.',
  },
  {
    heading: 'Tests',
    body: 'Generated pairs of texts check two promises: applying the edits to the first always gives the second, and no shorter set of edits exists, confirmed against a slower textbook method. The patch output is applied by a small parser in the tests.',
  },
];

interface EditorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

function Editor({ label, value, onChange }: EditorProps) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-4">
        <label htmlFor={label} className="font-semibold">{label}</label>
        <label className="link cursor-pointer text-sm focus-within:outline-2 focus-within:outline-accent">
          Open a file
          <input
            type="file"
            className="sr-only"
            onChange={(e) => {
              const input = e.target;
              void input.files?.[0]?.text().then((text) => {
                onChange(text);
                input.value = ''; // so the same file can be opened again
              });
            }}
          />
        </label>
      </div>
      <textarea
        id={label}
        value={value}
        onChange={(e) => { onChange(e.target.value); }}
        spellCheck={false}
        wrap="off"
        className="field block h-56 w-full resize-y font-mono text-[13px] leading-6"
      />
    </div>
  );
}

export default function DiffPage() {
  const [before, setBefore] = useState(sampleBefore);
  const [after, setAfter] = useState(sampleAfter);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [layout, setLayout] = useState<Layout>(() => (window.innerWidth < 768 ? 'unified' : 'split'));
  const [copyLabel, setCopyLabel] = useState('Copy as patch');

  // Typing stays responsive: React may finish the diff a moment later.
  const deferredBefore = useDeferredValue(before);
  const deferredAfter = useDeferredValue(after);
  const { result, rows } = useMemo(() => {
    const result = diffText(deferredBefore, deferredAfter, ignoreWhitespace);
    return { result, rows: toRows(result) };
  }, [deferredBefore, deferredAfter, ignoreWhitespace]);

  const identical = result.added === 0 && result.removed === 0;

  const copyPatch = async () => {
    try {
      await navigator.clipboard.writeText(toPatch(result));
      setCopyLabel('Copied');
    } catch {
      setCopyLabel('Copying was blocked');
    }
    setTimeout(() => { setCopyLabel('Copy as patch'); }, 2000);
  };

  return (
    <ProjectLayout
      title="Text diff"
      summary="Compare two pieces of text or code. Everything runs in your browser, so nothing you paste is uploaded."
      source="src/features/diff"
      notes={notes}
    >
      <div className="grid gap-5 md:grid-cols-2">
        <Editor label="Before" value={before} onChange={setBefore} />
        <Editor label="After" value={after} onChange={setAfter} />
      </div>

      <div className="mb-4 mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <p className="font-semibold" role="status">
          {identical
            ? 'No differences'
            : `${result.added.toLocaleString()} added, ${result.removed.toLocaleString()} removed`}
        </p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={ignoreWhitespace} onChange={(e) => { setIgnoreWhitespace(e.target.checked); }} />
          Ignore whitespace
        </label>
        <div className="flex flex-wrap gap-2 md:ml-auto">
          {(['split', 'unified'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={layout === option}
              onClick={() => { setLayout(option); }}
              className="button"
            >
              {option === 'split' ? 'Side by side' : 'Unified'}
            </button>
          ))}
          <button type="button" disabled={identical} onClick={() => { void copyPatch(); }} className="button">
            {copyLabel}
          </button>
        </div>
      </div>

      {rows.length > 0 && <DiffView key={`${deferredBefore}\0${deferredAfter}`} rows={rows} layout={layout} />}
    </ProjectLayout>
  );
}
