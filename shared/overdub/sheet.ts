/**
 * The sheet everyone draws on. It is one flat array of on/off cells: three inks
 * that share a 16-row pitch grid, then a small strip of drums.
 */
export const STEPS = 32;
export const PITCH_ROWS = 16;
export const DRUM_ROWS = 3;

/** Order matters: a cell's number depends on its layer's position here. */
export const LAYERS = ['bass', 'keys', 'pad', 'drums'] as const;
export type Layer = (typeof LAYERS)[number];
export type Ink = Exclude<Layer, 'drums'>;

export const DRUMS = LAYERS.indexOf('drums');
const LAYER_SIZE = PITCH_ROWS * STEPS;
export const CELL_COUNT = DRUMS * LAYER_SIZE + DRUM_ROWS * STEPS;

export type Sheet = Uint8Array;

export interface Position {
  layer: number;
  /** 0 is the top row, which is the highest pitch. */
  row: number;
  step: number;
}

export const rowsIn = (layer: number) => (layer === DRUMS ? DRUM_ROWS : PITCH_ROWS);

export const cellAt = ({ layer, row, step }: Position) => layer * LAYER_SIZE + row * STEPS + step;

export function positionOf(cell: number): Position {
  const layer = Math.floor(cell / LAYER_SIZE);
  const inLayer = cell - layer * LAYER_SIZE;
  return { layer, row: Math.floor(inLayer / STEPS), step: inLayer % STEPS };
}

export function paint(sheet: Sheet, cells: readonly number[], on: boolean): void {
  for (const cell of cells) sheet[cell] = on ? 1 : 0;
}

export function sheetFrom(filled: readonly number[]): Sheet {
  const sheet = new Uint8Array(CELL_COUNT);
  paint(sheet, filled, true);
  return sheet;
}

export function filledCells(sheet: Sheet): number[] {
  const cells: number[] = [];
  sheet.forEach((value, cell) => { if (value) cells.push(cell); });
  return cells;
}

/** Bass and pad join neighbouring cells into one long note. Keys and drums strike every cell. */
export const sustains = (layer: number) => LAYERS[layer] === 'bass' || LAYERS[layer] === 'pad';

/** Length in steps of the note that starts here, or 0 if none does. */
export function noteLength(sheet: Sheet, position: Position): number {
  const start = cellAt(position);
  if (!sheet[start]) return 0;
  if (!sustains(position.layer)) return 1;
  if (position.step > 0 && sheet[start - 1]) return 0;
  let length = 1;
  while (position.step + length < STEPS && sheet[start + length]) length++;
  return length;
}
