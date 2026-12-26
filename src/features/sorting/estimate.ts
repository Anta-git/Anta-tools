import type { Trace } from './trace';

export interface Estimate {
  nanoseconds: number;
  /** Extra time compared with the fastest, rounded. Zero marks the fastest. */
  percentSlower: number;
}

export function estimateTimes(sorts: { trace: Pick<Trace, 'comparisons' | 'writes'>; nsPerOp: number }[]): Estimate[] {
  const times = sorts.map(({ trace, nsPerOp }) => (trace.comparisons + trace.writes) * nsPerOp);
  const best = Math.min(...times);
  return times.map((nanoseconds) => ({
    nanoseconds,
    // At least 1, so that only the fastest is ever shown as the fastest.
    percentSlower: nanoseconds === best ? 0 : Math.max(1, Math.round((nanoseconds / best - 1) * 100)),
  }));
}

export const formatTime = (nanoseconds: number) =>
  nanoseconds < 1000 ? `${Math.round(nanoseconds).toString()} ns` : `${(nanoseconds / 1000).toFixed(1)} µs`;
