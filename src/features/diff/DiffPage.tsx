import { useDeferredValue, useMemo, useState } from 'react';
import ProjectLayout from '../../components/ProjectLayout';
import DiffView, { type Layout } from './DiffView';
import { toPatch } from './patch';
import { sampleAfter, sampleBefore } from './sample';
import { diffText, toRows } from './textDiff';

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
      summary="Paste two versions of something. Nothing gets uploaded."
      source="src/features/diff"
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

      <p className="mt-10 max-w-[65ch] text-muted">
        Uses <a className="link" href="https://doi.org/10.1007/BF01840446">Myers’ 1986 algorithm</a>, which is also
        Git’s default. Past 2,000 changed lines it stops looking for the shortest diff and shows one big replacement.
        “Copy as patch” gives you something <code>git apply</code> will take.
      </p>
    </ProjectLayout>
  );
}
