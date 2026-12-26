import { useMemo, useState } from 'react';
import ProjectLayout from '../../components/ProjectLayout';
import { algorithmKeys, algorithms, type AlgorithmKey } from './algorithms';
import { inputShapes, makeInput, type InputShape } from './inputs';
import Player from './Player';
import { recordTrace } from './trace';

const notes = [
  {
    heading: 'Algorithms as generators',
    body: 'Each sort is a plain generator that yields the comparisons and moves it makes. It has no idea a browser exists, so the same code runs the animation, fills the table and is checked by the tests.',
  },
  {
    heading: 'Stepping backwards',
    body: 'A sort is recorded in full before it plays. The recording keeps a copy of the array every 256 operations, so any step can be rebuilt by replaying at most 256 operations from the nearest copy. Storing the array at every step would be simpler, but at 120 values bubble sort takes more than ten thousand of them.',
  },
  {
    heading: 'Counting work, not time',
    body: 'The table compares operations, because timing arrays this small in a browser mostly measures noise. Try “Few distinct values” at a large size: this quicksort splits badly around repeated values, and the count shows it.',
  },
  {
    heading: 'Tests',
    body: 'Every algorithm is run against hundreds of generated arrays, including empty, single-value and repeated-value ones, and compared with the built-in sort. Seeking to a step is checked against playing up to it.',
  },
];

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
      summary="Play five sorting algorithms on the same data, one operation at a time, and compare how much work each one does."
      source="src/features/sorting"
      notes={notes}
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

      <h2 className="mt-12 text-2xl">Work done on this data</h2>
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
    </ProjectLayout>
  );
}
