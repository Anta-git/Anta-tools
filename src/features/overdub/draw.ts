import { DRUMS, DRUM_ROWS, LAYERS, noteLength, PITCH_ROWS, rowsIn, STEPS, type Position, type Sheet } from '../../../shared/overdub/sheet';

/** Printing inks. Where two overlap they multiply, the way they do on paper. */
export const INKS = { bass: '#0078bf', keys: '#ff4c5e', pad: '#ffd21f', drums: '#23262b' };
const PAPER = '#fafaf7';

export const PLAYER_COLOURS = ['#7a3ff2', '#00875a', '#c2410c', '#be185d', '#0e7490', '#4d7c0f'];
export const playerColour = (player: number) => PLAYER_COLOURS[(player - 1) % PLAYER_COLOURS.length] ?? '#7a3ff2';

export interface Layout {
  width: number;
  height: number;
  stepWidth: number;
  rowHeight: number;
  drumTop: number;
}

const GAP_ROWS = 0.7;

export function layoutFor(width: number, height: number): Layout {
  const rowHeight = height / (PITCH_ROWS + GAP_ROWS + DRUM_ROWS);
  return { width, height, stepWidth: width / STEPS, rowHeight, drumTop: rowHeight * (PITCH_ROWS + GAP_ROWS) };
}

const topOf = (layout: Layout, { layer, row }: { layer: number; row: number }) =>
  (layer === DRUMS ? layout.drumTop : 0) + row * layout.rowHeight;

/** The cell under a point. Drums have their own strip, so they never need choosing. */
export function positionAt(layout: Layout, x: number, y: number, ink: number): Position {
  const clamp = (value: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(value)));
  const step = clamp(x / layout.stepWidth, STEPS);
  return y >= layout.drumTop - (GAP_ROWS / 2) * layout.rowHeight
    ? { layer: DRUMS, row: clamp((y - layout.drumTop) / layout.rowHeight, DRUM_ROWS), step }
    : { layer: ink, row: clamp(y / layout.rowHeight, PITCH_ROWS), step };
}

export interface Scene {
  sheet: Sheet;
  /** Position in the loop, or null when it isn't playing. */
  playhead: number | null;
  cursors: { position: Position; colour: string }[];
  /** Notes swell as they are played, unless the visitor asked for less motion. */
  swell: boolean;
}

export function drawSheet(ctx: CanvasRenderingContext2D, layout: Layout, scene: Scene, grain: CanvasPattern | null): void {
  const { width, height, stepWidth, rowHeight, drumTop } = layout;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);

  for (let step = 1; step < STEPS; step++) {
    ctx.fillStyle = step % 8 === 0 ? '#23262b55' : '#23262b14';
    const x = Math.round(step * stepWidth);
    ctx.fillRect(x, 0, 1, rowHeight * PITCH_ROWS);
    ctx.fillRect(x, drumTop, 1, rowHeight * DRUM_ROWS);
  }

  ctx.globalCompositeOperation = 'multiply';
  // Pad first and bass last, though multiplying makes the order almost invisible.
  for (const name of ['pad', 'keys', 'bass', 'drums'] as const) {
    const layer = LAYERS.indexOf(name);
    ctx.fillStyle = INKS[name];
    for (let row = 0; row < rowsIn(layer); row++) {
      for (let step = 0; step < STEPS; step++) {
        const length = noteLength(scene.sheet, { layer, row, step });
        if (length > 0) drawNote(ctx, layout, { layer, row, step }, length, scene);
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';

  if (grain) {
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, width, height);
  }

  if (scene.playhead !== null) {
    ctx.fillStyle = '#23262b';
    ctx.fillRect(scene.playhead * stepWidth - 1, 0, 2, height);
  }

  for (const { position, colour } of scene.cursors) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3;
    ctx.strokeRect(position.step * stepWidth, topOf(layout, position), stepWidth, rowHeight);
  }
}

function drawNote(ctx: CanvasRenderingContext2D, layout: Layout, position: Position, length: number, scene: Scene): void {
  const { stepWidth, rowHeight } = layout;
  const played = scene.playhead === null ? -1 : scene.playhead - position.step;
  const sounding = played >= 0 && played < length;
  const swell = scene.swell && sounding ? 1 + 0.35 * Math.max(0, 1 - played) : 1;

  const x = position.step * stepWidth;
  const middle = topOf(layout, position) + rowHeight / 2;
  const radius = (Math.min(stepWidth, rowHeight) / 2) * swell;
  ctx.beginPath();

  switch (LAYERS[position.layer]) {
    case 'pad':
      ctx.rect(x, middle - (rowHeight / 2) * swell, length * stepWidth, rowHeight * swell);
      break;
    case 'bass': {
      const thickness = rowHeight * 0.56 * swell;
      ctx.roundRect(x + 1, middle - thickness / 2, length * stepWidth - 2, thickness, thickness / 2);
      break;
    }
    case 'keys':
      ctx.arc(x + stepWidth / 2, middle, radius, 0, Math.PI * 2);
      break;
    default:
      drumShape(ctx, position.row, x + stepWidth / 2, middle, radius);
  }
  ctx.fill();
}

function drumShape(ctx: CanvasRenderingContext2D, row: number, x: number, y: number, radius: number): void {
  if (row === 0) {
    ctx.arc(x, y, radius * 0.38, 0, Math.PI * 2);
  } else if (row === 1) {
    ctx.moveTo(x, y - radius * 0.85);
    ctx.lineTo(x + radius * 0.85, y + radius * 0.75);
    ctx.lineTo(x - radius * 0.85, y + radius * 0.75);
  } else {
    ctx.rect(x - radius * 0.8, y - radius * 0.8, radius * 1.6, radius * 1.6);
  }
}

/** Flecks of paper showing through the ink. */
export function makeGrain(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const size = 160;
  const tile = document.createElement('canvas');
  tile.width = tile.height = size;
  const tileContext = tile.getContext('2d');
  if (!tileContext) return null;
  const image = tileContext.createImageData(size, size);
  for (let i = 0; i < image.data.length; i += 4) {
    image.data.set([250, 250, 247, Math.random() ** 5 * 190], i);
  }
  tileContext.putImageData(image, 0, 0);
  return ctx.createPattern(tile, 'repeat');
}
