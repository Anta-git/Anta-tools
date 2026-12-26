import { useMemo, useState } from 'react';
import { algorithms } from '../features/sorting/algorithms';
import { makeInput } from '../features/sorting/inputs';
import { ramp } from '../features/sorting/ramp';
import { recordTrace } from '../features/sorting/trace';
import { weave } from '../features/sorting/weave';

const WIDTH = 1200;
const HEIGHT = 320;
const choices = ['quick', 'heap', 'insertion'] as const;

/** A whole sort drawn as one picture, using the same recordings as the sorting page. */
export default function SortWeave() {
  const [selected, setSelected] = useState<(typeof choices)[number]>('quick');
  const strands = useMemo(
    () => weave(recordTrace(algorithms[selected].sort, makeInput('shuffled', 26, 11)), WIDTH, HEIGHT),
    [selected],
  );

  return (
    <figure>
      <svg
        key={selected}
        viewBox={`0 0 ${WIDTH.toString()} ${HEIGHT.toString()}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${algorithms[selected].label} sort: 26 shuffled lines cross until they run in order.`}
        className="weave-reveal block h-52 w-full sm:h-80"
      >
        {strands.map(({ rank, path }) => (
          <path
            key={rank}
            d={path}
            fill="none"
            strokeWidth={3}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={{ stroke: ramp(rank) }}
          />
        ))}
      </svg>
      <figcaption className="mx-auto mt-5 flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 sm:px-8">
        <p className="max-w-[60ch] text-muted">
          A real sort, start to finish. Each line is one number, shuffled on the left and in order on the right.
        </p>
        <div role="group" aria-label="Algorithm" className="flex gap-2">
          {choices.map((key) => (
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
      </figcaption>
    </figure>
  );
}
