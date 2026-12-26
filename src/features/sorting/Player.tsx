import { useEffect, useState } from 'react';
import { frameAt, type Frame, type Trace } from './trace';
import { playTone } from './tone';
import { usePlayback } from './usePlayback';

const barColor = (frame: Frame, index: number) => {
  const { op, settled } = frame;
  if (op && op.kind !== 'settle' && !settled.every(Boolean)) {
    const active = op.i === index || ('j' in op && op.j === index);
    if (active) return op.kind === 'compare' ? 'bg-low' : 'bg-high';
  }
  return settled[index] ? 'bg-mid' : 'bg-muted/45';
};

const legend = [
  ['bg-low', 'Comparing'],
  ['bg-high', 'Moving'],
  ['bg-mid', 'In final position'],
];

function describe({ op }: Frame, finished: boolean): string {
  if (finished) return 'Sorted';
  if (!op) return 'Ready';
  switch (op.kind) {
    case 'compare':
      return `Compare positions ${(op.i + 1).toString()} and ${(op.j + 1).toString()}`;
    case 'swap':
      return `Swap positions ${(op.i + 1).toString()} and ${(op.j + 1).toString()}`;
    case 'write':
      return `Write ${op.value.toString()} to position ${(op.i + 1).toString()}`;
    case 'settle':
      return `Position ${(op.i + 1).toString()} is final`;
  }
}

export default function Player({ trace, label }: { trace: Trace; label: string }) {
  // The slider is logarithmic: 4 to 2,000 operations per second.
  const [speed, setSpeed] = useState(1.9);
  const [sound, setSound] = useState(false);
  const rate = Math.round(10 ** speed);
  const length = trace.ops.length;
  const { position, playing, toggle, seek } = usePlayback(length, rate);

  const frame = frameAt(trace, position);
  const max = Math.max(...frame.values);

  const op = frame.op;
  const sounding = op && op.kind !== 'settle' ? frame.values[op.i] / max : null;
  useEffect(() => {
    if (sound && playing && sounding !== null) playTone(sounding);
  }, [sound, playing, position, sounding]);

  return (
    <div className="panel p-4 sm:p-6">
      <div
        role="img"
        aria-label={`${label} sort, ${frame.values.length.toString()} values, step ${position.toString()} of ${length.toString()}`}
        className="flex h-56 items-end gap-px sm:h-80 sm:gap-0.5"
      >
        {frame.values.map((value, i) => (
          <div
            key={i}
            className={`min-w-0 flex-1 rounded-t-[2px] ${barColor(frame, i)}`}
            style={{ height: `${((value / max) * 100).toString()}%` }}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-muted">
        <p>{describe(frame, position === length)}</p>
        <ul className="flex flex-wrap gap-x-4">
          {legend.map(([color, name]) => (
            <li key={name} className="flex items-center gap-1.5">
              <span className={`size-2.5 rounded-[2px] ${color}`} />
              {name}
            </li>
          ))}
        </ul>
      </div>

      <label className="mt-4 flex items-center gap-3">
        <span className="sr-only">Step</span>
        <input
          type="range"
          min={0}
          max={length}
          value={position}
          onChange={(e) => { seek(Number(e.target.value)); }}
          className="min-w-0 flex-1"
        />
        <span className="min-w-24 text-right text-sm tabular-nums text-muted">
          {position.toLocaleString()} / {length.toLocaleString()}
        </span>
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={toggle} className="button button-primary min-w-24">
          {playing ? 'Pause' : position === length ? 'Replay' : 'Play'}
        </button>
        <button type="button" onClick={() => { seek(position - 1); }} disabled={position === 0} className="button">
          Step back
        </button>
        <button type="button" onClick={() => { seek(position + 1); }} disabled={position === length} className="button">
          Step forward
        </button>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={sound} onChange={(e) => { setSound(e.target.checked); }} />
          Sound
        </label>
        <label className="flex items-center gap-3 sm:ml-auto">
          Speed
          <input
            type="range"
            min={0.6}
            max={3.3}
            step={0.1}
            value={speed}
            onChange={(e) => { setSpeed(Number(e.target.value)); }}
            aria-valuetext={`${rate.toString()} operations per second`}
            className="w-28"
          />
          <span className="w-16 text-sm tabular-nums text-muted">{rate.toLocaleString()}/s</span>
        </label>
      </div>
    </div>
  );
}
