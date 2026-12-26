import { STEPS } from './sheet';

/**
 * Where the loop is, written so that every computer can work it out alone:
 * step 0 happened at `epoch` on the room's clock, and steps are evenly spaced.
 */
export interface Timing {
  bpm: number;
  epoch: number;
}

export const MIN_BPM = 60;
export const MAX_BPM = 160;

/** Each step is an eighth note. */
export const stepMs = (bpm: number) => 60_000 / bpm / 2;

/** Steps since the epoch, with a fraction. It keeps counting past the end of the loop. */
export const stepsElapsed = ({ bpm, epoch }: Timing, roomTime: number) => (roomTime - epoch) / stepMs(bpm);

export const timeOfStep = ({ bpm, epoch }: Timing, step: number) => epoch + step * stepMs(bpm);

export const wrapStep = (step: number) => ((step % STEPS) + STEPS) % STEPS;

/** Change speed without moving the playhead. */
export function retime(timing: Timing, bpm: number, roomTime: number): Timing {
  return { bpm, epoch: roomTime - stepsElapsed(timing, roomTime) * stepMs(bpm) };
}
