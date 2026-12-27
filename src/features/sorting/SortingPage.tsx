import { useMemo, useState } from 'react';
import HowItWorks from '../../components/HowItWorks';
import ProjectLayout from '../../components/ProjectLayout';
import { algorithmKeys, algorithms, type AlgorithmKey } from './algorithms';
import { inputShapes, makeInput, type InputShape } from './inputs';
import Player from './Player';
import { estimateTimes, formatTime } from './estimate';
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

  const estimates = estimateTimes(traces.map(({ key, trace }) => ({ trace, nsPerOp: algorithms[key].nsPerOp })));
  const current = traces.find(({ key }) => key === selected) ?? traces[0];
  const number = 'whitespace-nowrap px-3 py-2.5 text-right tabular-nums';

  return (
    <ProjectLayout
      title="Sorting"
      summary="Pick a sort and press play. Drag the slider to go back and forth."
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

      <h2 className="mt-12 text-2xl">Which is fastest here?</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-3xl">
          <thead className="border-b border-line text-sm text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Algorithm</th>
              {['Estimated time', 'Speed', 'Comparisons', 'Array writes', 'Average case', 'Worst case', 'Extra space'].map(
                (heading) => (
                  <th key={heading} scope="col" className="px-3 py-2 text-right font-medium">{heading}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {traces.map(({ key, trace }, i) => {
              const { nanoseconds, percentSlower } = estimates[i];
              return (
                <tr
                  key={key}
                  className={`border-b border-line ${percentSlower === 0 ? 'bg-added' : ''} ${key === selected ? 'font-semibold' : ''}`}
                >
                  <th scope="row" className="px-3 py-2.5 text-left font-[inherit]">{algorithms[key].label}</th>
                  <td className={number}>{formatTime(nanoseconds)}</td>
                  <td className={number}>
                    {percentSlower === 0 ? 'Fastest' : `${percentSlower.toLocaleString()}% slower`}
                  </td>
                  <td className={number}>{trace.comparisons.toLocaleString()}</td>
                  <td className={number}>{trace.writes.toLocaleString()}</td>
                  <td className={number}>{algorithms[key].average}</td>
                  <td className={number}>{algorithms[key].worst}</td>
                  <td className={number}>{algorithms[key].space}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 max-w-[65ch] text-sm text-muted">
        Times are estimates: comparisons plus writes, multiplied by how long one took on average when each sort was
        timed in Node.js on shuffled data. Your computer will differ. The animation speed has nothing to do with it.
      </p>

      <HowItWorks>
        <p>
          Each sort is a generator function that yields every comparison, swap and write as it makes it. The page runs
          all five to the end before you press play and keeps the list of steps. The animation reads from that list, and
          so do the counts in the table.
        </p>
        <p>
          Going backwards would be awkward if the page only had the steps, so it also saves a copy of the array every
          256 of them. To show any point on the slider, it takes the last copy before that point and replays the steps
          in between.
        </p>
      </HowItWorks>
    </ProjectLayout>
  );
}
