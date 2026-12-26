import { LAYERS, noteLength, rowsIn, type Position, type Sheet } from '../../../shared/overdub/sheet';
import { stepMs, stepsElapsed, timeOfStep, wrapStep } from '../../../shared/overdub/timing';
import type { RoomClient } from './client';
import { Synth } from './synth';

const CHECK_EVERY_MS = 25;
const LOOK_AHEAD_MS = 120;
/** Browsers slow background tabs down to about one timer a second. */
const HIDDEN_LOOK_AHEAD_MS = 1500;

export function notesAt(sheet: Sheet, step: number): (Position & { length: number })[] {
  return LAYERS.flatMap((_, layer) =>
    Array.from({ length: rowsIn(layer) }, (_, row) => {
      const position = { layer, row, step };
      return { ...position, length: noteLength(sheet, position) };
    }).filter(({ length }) => length > 0));
}

/**
 * Plays a room's loop. JavaScript timers are too shaky to play music with, so a
 * rough timer looks a little way ahead and books each note on the audio
 * hardware's own clock, which is exact.
 */
export class Player {
  private readonly client: RoomClient;
  private audio: { context: AudioContext; synth: Synth } | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextStep = 0;
  private epoch: number | undefined;

  constructor(client: RoomClient) {
    this.client = client;
  }

  /** Must be called from a click or key press, or the browser keeps the page silent. */
  play(): void {
    if (!this.audio) {
      const context = new AudioContext();
      this.audio = { context, synth: new Synth(context) };
    }
    void this.audio.context.resume();
    this.epoch = undefined;
    clearInterval(this.timer);
    this.timer = setInterval(() => { this.bookNotes(); }, CHECK_EVERY_MS);
  }

  pause(): void {
    clearInterval(this.timer);
    void this.audio?.context.suspend();
  }

  close(): void {
    clearInterval(this.timer);
    void this.audio?.context.close();
    this.audio = null;
  }

  /** Lets you hear a note as you draw it. */
  preview(position: Position): void {
    if (this.audio?.context.state !== 'running' || !this.client.timing) return;
    this.audio.synth.play(position, this.audio.context.currentTime, stepMs(this.client.timing.bpm) / 1000);
  }

  private bookNotes(): void {
    const { timing, clock, view } = this.client;
    if (this.audio?.context.state !== 'running' || !timing || !clock.synced) return;
    const { context, synth } = this.audio;
    const now = performance.now();

    // The loop moved, because we just started or someone changed the tempo.
    if (timing.epoch !== this.epoch) {
      this.epoch = timing.epoch;
      this.nextStep = 0;
    }
    // Skip anything already missed instead of playing it late.
    this.nextStep = Math.max(this.nextStep, Math.ceil(stepsElapsed(timing, clock.roomTime(now))));

    const horizon = now + (document.hidden ? HIDDEN_LOOK_AHEAD_MS : LOOK_AHEAD_MS);
    for (;;) {
      const due = clock.localTime(timeOfStep(timing, this.nextStep));
      if (due > horizon) return;
      const at = toAudioTime(context, due);
      for (const { length, ...position } of notesAt(view, wrapStep(this.nextStep))) {
        synth.play(position, at, (length * stepMs(timing.bpm)) / 1000);
      }
      this.nextStep++;
    }
  }
}

/** Converts a `performance.now()` time to the audio clock, allowing for the delay in the speakers. */
function toAudioTime(context: AudioContext, localTime: number): number {
  const { contextTime = 0, performanceTime = 0 } = context.getOutputTimestamp();
  const at = performanceTime > 0
    ? contextTime + (localTime - performanceTime) / 1000
    : context.currentTime + (localTime - performance.now()) / 1000;
  return Math.max(at, context.currentTime);
}
