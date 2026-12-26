import type { Trace } from './trace';

export interface Strand {
  /** Final rank from 0 (smallest) to 1 (largest). */
  rank: number;
  path: string;
}

/**
 * Turn a swap-based sort into one line per value: x is time (counted in
 * swaps), y is the value's position in the array.
 *
 * Merge sort moves values through a second array, so it can't be drawn this way.
 */
export function weave(trace: Trace, width: number, height: number): Strand[] {
  const order = [...trace.checkpoints[0].values];
  const swaps = trace.ops.filter((op) => op.kind === 'swap');
  const lead = width * 0.04; // short straight run at both ends
  const x = (step: number) => lead + (step / swaps.length) * (width - 2 * lead);
  const y = (index: number) => ((index + 0.5) / order.length) * height;
  const point = (step: number, index: number) => `${x(step).toFixed(1)} ${y(index).toFixed(1)}`;

  const paths = new Map(order.map((value, i) => [value, `M0 ${y(i).toFixed(1)}`]));
  const extend = (value: number, part: string) => {
    paths.set(value, (paths.get(value) ?? '') + part);
  };

  swaps.forEach(({ i, j }, step) => {
    if (i === j) return;
    extend(order[i], `L${point(step, i)}L${point(step + 1, j)}`);
    extend(order[j], `L${point(step, j)}L${point(step + 1, i)}`);
    [order[i], order[j]] = [order[j], order[i]];
  });
  order.forEach((value, i) => {
    extend(value, `L${width.toString()} ${y(i).toFixed(1)}`);
  });

  return order.map((value, i) => ({
    rank: order.length > 1 ? i / (order.length - 1) : 0,
    path: paths.get(value) ?? '',
  }));
}
