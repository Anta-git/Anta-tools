/**
 * Records a whole sort up front, then answers "what did the array look like
 * after operation p?" for any p. That makes pausing, stepping backwards and
 * scrubbing the same operation as playing.
 */
import type { Op, SortFn } from './algorithms';

/** Replaying from the nearest checkpoint bounds the cost of any seek. */
const CHECKPOINT_EVERY = 256;

interface Snapshot {
  values: number[];
  settled: boolean[];
}

export interface Trace {
  ops: Op[];
  checkpoints: Snapshot[];
  comparisons: number;
  /** Array writes. A swap counts as two. */
  writes: number;
}

export interface Frame extends Snapshot {
  /** The operation that produced this frame. */
  op: Op | null;
}

function apply({ values, settled }: Snapshot, op: Op) {
  switch (op.kind) {
    case 'swap':
      [values[op.i], values[op.j]] = [values[op.j], values[op.i]];
      break;
    case 'write':
      values[op.i] = op.value;
      break;
    case 'settle':
      settled[op.i] = true;
      break;
    case 'compare':
      break;
  }
}

const copy = ({ values, settled }: Snapshot): Snapshot => ({
  values: [...values],
  settled: [...settled],
});

export function recordTrace(sort: SortFn, input: readonly number[]): Trace {
  const ops = [...sort([...input])];
  const state: Snapshot = { values: [...input], settled: input.map(() => false) };
  const trace: Trace = { ops, checkpoints: [], comparisons: 0, writes: 0 };

  ops.forEach((op, index) => {
    if (index % CHECKPOINT_EVERY === 0) trace.checkpoints.push(copy(state));
    apply(state, op);
    if (op.kind === 'compare') trace.comparisons++;
    if (op.kind === 'swap') trace.writes += 2;
    if (op.kind === 'write') trace.writes++;
  });
  if (trace.checkpoints.length === 0) trace.checkpoints.push(state);

  return trace;
}

/** The array after the first `position` operations. */
export function frameAt(trace: Trace, position: number): Frame {
  const end = Math.max(0, Math.min(position, trace.ops.length));
  const index = Math.min(Math.floor(end / CHECKPOINT_EVERY), trace.checkpoints.length - 1);
  const state = copy(trace.checkpoints[index]);
  for (let p = index * CHECKPOINT_EVERY; p < end; p++) apply(state, trace.ops[p]);

  if (end === trace.ops.length) state.settled.fill(true);
  return { ...state, op: end > 0 ? trace.ops[end - 1] : null };
}
