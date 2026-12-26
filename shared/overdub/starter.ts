import { cellAt, LAYERS, PITCH_ROWS, type Layer } from './sheet';

/** What a new room plays before anyone touches it. Pitches count up from the bottom row. */
const long: [Layer, pitch: number, from: number, to: number][] = [
  ['bass', 0, 0, 2], ['bass', 0, 4, 5], ['bass', 3, 7, 7],
  ['bass', 1, 8, 10], ['bass', 1, 12, 13], ['bass', 3, 15, 15],
  ['bass', 4, 16, 18], ['bass', 4, 20, 21], ['bass', 3, 23, 23],
  ['bass', 2, 24, 26], ['bass', 2, 28, 29], ['bass', 1, 31, 31],
  ['pad', 5, 0, 7], ['pad', 6, 0, 15], ['pad', 8, 0, 15], ['pad', 9, 8, 23],
  ['pad', 7, 16, 31], ['pad', 5, 24, 31], ['pad', 10, 24, 31],
];

const keys: [step: number, pitch: number][] = [
  [0, 13], [3, 14], [4, 13], [6, 12], [8, 11], [11, 12], [12, 13], [14, 11],
  [16, 12], [19, 13], [20, 12], [22, 10], [24, 10], [26, 11], [27, 12], [30, 14],
];

const kick = [0, 5, 8, 13, 16, 21, 24, 27, 29];
const snare = [2, 6, 10, 14, 18, 22, 26, 30, 31];
const hat = [1, 3, 4, 5, 7, 9, 11, 12, 13, 15, 17, 19, 20, 21, 23, 25, 27, 28, 29];

const at = (layer: Layer, row: number, step: number) => cellAt({ layer: LAYERS.indexOf(layer), row, step });
const rowOf = (pitch: number) => PITCH_ROWS - 1 - pitch;

export const STARTER_BPM = 96;
export const starterCells: number[] = [
  ...long.flatMap(([layer, pitch, from, to]) =>
    Array.from({ length: to - from + 1 }, (_, i) => at(layer, rowOf(pitch), from + i))),
  ...keys.map(([step, pitch]) => at('keys', rowOf(pitch), step)),
  ...[hat, snare, kick].flatMap((steps, row) => steps.map((step) => at('drums', row, step))),
];
