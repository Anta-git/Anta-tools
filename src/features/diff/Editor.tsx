import { useId } from 'react';
import { lineColor, wordColor, type Tone } from './colors';
import type { Segment } from './textDiff';

export interface HighlightedLine {
  segments: Segment[];
  changed: boolean;
}

interface EditorProps {
  label: string;
  tone: Tone;
  value: string;
  lines: HighlightedLine[];
  onChange: (value: string) => void;
}

/** Both layers must wrap text at exactly the same places. */
const textLayout =
  'col-start-1 row-start-1 whitespace-pre-wrap p-3 font-mono text-sm leading-6 [overflow-wrap:anywhere] [tab-size:4]';

/**
 * A text box with coloured differences. A textarea can't colour its own text,
 * so the colours are drawn on a copy behind it. The copy also sets the height,
 * which lets the two scroll together as one element.
 */
export default function Editor({ label, tone, value, lines, onChange }: EditorProps) {
  const id = useId();

  return (
    <div className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-4">
        <label htmlFor={id} className="font-semibold">{label}</label>
        <label className="link cursor-pointer text-sm focus-within:outline-2 focus-within:outline-accent">
          Open a file
          <input
            type="file"
            className="sr-only"
            onChange={(e) => {
              const input = e.target;
              void input.files?.[0]?.text().then((text) => {
                onChange(text.replace(/\r\n?/g, '\n'));
                input.value = ''; // so the same file can be opened again
              });
            }}
          />
        </label>
      </div>
      <div className="panel h-72 resize-y overflow-auto focus-within:border-ink sm:h-96">
        <div className="grid min-h-full">
          <div aria-hidden="true" className={`${textLayout} text-transparent`}>
            {lines.map(({ segments, changed }, i) => (
              <div key={i} className={`-mx-3 min-h-6 px-3 ${changed ? lineColor[tone] : ''}`}>
                {segments.map((segment, s) => (
                  <span key={s} className={segment.changed ? `rounded-[2px] ${wordColor[tone]}` : ''}>
                    {segment.text}
                  </span>
                ))}
              </div>
            ))}
            {/* The empty line the cursor sits on after a final newline. */}
            <div className="min-h-6" />
          </div>
          <textarea
            id={id}
            value={value}
            onChange={(e) => { onChange(e.target.value); }}
            spellCheck={false}
            placeholder="Paste text here"
            className={`${textLayout} m-0 block h-full w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted`}
          />
        </div>
      </div>
    </div>
  );
}
