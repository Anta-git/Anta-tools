import { useMemo, useState } from 'react';
import ProjectLayout from '../../components/ProjectLayout';
import { algorithmKeys, algorithms, type AlgorithmKey } from './algorithms';
import { inputShapes, makeInput, type InputShape } from './inputs';
import Player from './Player';
import { recordTrace } from './trace';

export default function SortingPage() {
  const [selected, setSelected] = useState<AlgorithmKey>('heap');
  const [shape, setShape] = useState<InputShape>('shuffled');
  const [size, setSize] = useState(48);
  const [seed, setSeed] = useState(7);

  const traces = useMemo(() => {
    const input = makeInput(shape, size, seed);
    return algorithmKeys.map((key) => ({ key, trace: recordTrace(algorithms[key].sort, input) }));
  }, [shape, size, seed]);

  const current = traces.find(({ key }) => key === selected) ?? traces[0];
  const number = 'py-2.5 pl-4 text-right tabular-nums';

  return (
    <ProjectLayout
      title="Sorting"
      summary="Five sorts, same data. Drag the slider to run one backwards."
      source="src/features/sorting"
    >
      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div role="group" aria-label="Algorithm" className="flex flex-wrap gap-2">
          {algorithmKeys.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === selected}
              onClick={() => { setSelected(key); }}
              className="button"
            >
              {algorithms[key].label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 lg:ml-auto">
          <label className="flex items-center gap-2">
            Data
            <select value={shape} onChange={(e) => { setShape(e.target.value as InputShape); }} className="field">
              {Object.entries(inputShapes).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            Size
            <input
              type="range"
              min={8}
              max={120}
              value={size}
              onChange={(e) => { setSize(Number(e.target.value)); }}
              className="w-28"
            />
            <span className="w-8 text-sm tabular-nums text-muted">{size}</span>
          </label>
          <button type="button" onClick={() => { setSeed((s) => s + 1); }} disabled={shape === 'reversed'} className="button">
            New data
          </button>
        </div>
      </div>

      {/* A new key restarts playback whenever the recording changes. */}
      <Player
        key={[selected, shape, size, seed].join()}
        trace={current.trace}
        label={algorithms[selected].label}
      />

      <h2 className="mt-12 text-2xl">Operation counts</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-xl">
          <thead className="border-b border-line text-sm text-muted">
            <tr>
              <th scope="col" className="py-2 text-left font-medium">Algorithm</th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">Comparisons</th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">Array writes</th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">Average case</th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">Worst case</th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">Extra space</th>
            </tr>
          </thead>
          <tbody>
            {traces.map(({ key, trace }) => (
              <tr key={key} className={`border-b border-line ${key === selected ? 'font-semibold' : ''}`}>
                <th scope="row" className="py-2.5 text-left font-[inherit]">{algorithms[key].label}</th>
                <td className={number}>{trace.comparisons.toLocaleString()}</td>
                <td className={number}>{trace.writes.toLocaleString()}</td>
                <td className={number}>{algorithms[key].average}</td>
                <td className={number}>{algorithms[key].worst}</td>
                <td className={number}>{algorithms[key].space}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-6 max-w-[65ch] text-muted">
        The whole sort is recorded before it plays, with a copy of the array saved every 256 steps. Moving the
        slider starts from the nearest copy and replays from there. Quicksort falls apart on “Few distinct
        values” because all the duplicates land on one side of the pivot.
      </p>
    </ProjectLayout>
  );
}
