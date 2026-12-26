import { describe, expect, it } from 'vitest';
import { algorithmKeys, algorithms } from './algorithms';
import { estimateTimes, formatTime } from './estimate';
import { inputShapes, makeInput, seededRandom, type InputShape } from './inputs';
import { frameAt, recordTrace } from './trace';

const sorted = (values: number[]) => values.toSorted((a, b) => a - b);

describe.each(algorithmKeys)('%s sort', (key) => {
  const { sort } = algorithms[key];

  it('matches the built-in sort on generated arrays', () => {
    const random = seededRandom(1);
    for (let run = 0; run < 300; run++) {
      const input = Array.from({ length: Math.floor(random() * 40) }, () => Math.floor(random() * 20));
      const trace = recordTrace(sort, input);
      expect(frameAt(trace, trace.ops.length).values).toEqual(sorted(input));
    }
  });

  it('only settles a position once its value is final', () => {
    const input = makeInput('shuffled', 40, 3);
    const trace = recordTrace(sort, input);
    const expected = sorted(input);
    for (let p = 0; p <= trace.ops.length; p++) {
      const { values, settled } = frameAt(trace, p);
      settled.forEach((done, i) => {
        if (done) expect(values[i]).toBe(expected[i]);
      });
    }
  });

  it('seeks to the same frame that playing forwards reaches', () => {
    const input = makeInput('shuffled', 60, 5);
    const trace = recordTrace(sort, input);
    const live = [...input];
    const steps = sort(live);
    for (let p = 0; !steps.next().done; p++) {
      expect(frameAt(trace, p + 1).values).toEqual(live);
    }
  });
});

describe('makeInput', () => {
  it.each(Object.keys(inputShapes) as InputShape[])('is repeatable for %s data', (shape) => {
    expect(makeInput(shape, 30, 9)).toEqual(makeInput(shape, 30, 9));
    expect(makeInput(shape, 30, 9)).toHaveLength(30);
  });
});

describe('estimateTimes', () => {
  it('compares every sort with the fastest', () => {
    const estimates = estimateTimes([
      { trace: { comparisons: 100, writes: 100 }, nsPerOp: 2 },
      { trace: { comparisons: 60, writes: 40 }, nsPerOp: 2 },
      { trace: { comparisons: 60, writes: 40 }, nsPerOp: 2.001 },
    ]);
    expect(estimates.map((e) => e.percentSlower)).toEqual([100, 0, 1]);
    expect(estimates[0].nanoseconds).toBe(400);
  });

  it('switches units', () => {
    expect(formatTime(431.6)).toBe('432 ns');
    expect(formatTime(5840)).toBe('5.8 µs');
  });
});
