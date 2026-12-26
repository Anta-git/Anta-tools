import type { Box, Items, Picture, Stroke } from '../../../shared/canvas/model';
import { colourFor } from '../../../shared/canvas/names';
import type { Live, Person } from '../../../shared/canvas/protocol';
import { CORNERS, cornerOf, toScreen, type Camera, type Point } from './geometry';

const PAPER = '#ffffff';
const DOTS = '#d5dbe1';
const SELECTION = '#1d4ed8';
const DOT_GAP = 32;
export const HANDLE = 6;

export interface Scene {
  items: Items;
  itemsVersion: number;
  live: Map<number, Live>;
  cursors: Map<number, Point>;
  people: Person[];
  camera: Camera;
  selected: string | null;
}

type Inked = Pick<Stroke, 'colour' | 'erase' | 'width' | 'points'>;

/**
 * Draws the canvas in two layers, pictures underneath and ink on top, so the
 * eraser can remove ink without touching a picture. Finished ink is kept as an
 * image and only redrawn when it changes, because a busy canvas has thousands of
 * strokes and a moving cursor shouldn't mean drawing them all again.
 */
export class Painter {
  private readonly canvas: HTMLCanvasElement;
  private readonly screen: CanvasRenderingContext2D;
  private readonly ink = layer();
  private readonly mixed = layer();
  private inkIsFor = '';
  private readonly paths = new WeakMap<number[], Path2D>();
  private readonly pictures = new Map<string, HTMLImageElement>();
  private readonly fileUrl: (file: string) => string;
  private readonly onPictureLoaded: () => void;

  constructor(canvas: HTMLCanvasElement, fileUrl: (file: string) => string, onPictureLoaded: () => void) {
    this.canvas = canvas;
    this.screen = contextOf(canvas);
    this.fileUrl = fileUrl;
    this.onPictureLoaded = onPictureLoaded;
  }

  paint(scene: Scene): void {
    const { screen: ctx, canvas } = this;
    const { camera } = scene;
    const density = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    for (const { canvas: each } of [ctx, this.ink, this.mixed]) {
      const [w, h] = [Math.round(width * density), Math.round(height * density)];
      if (each.width !== w || each.height !== h) {
        each.width = w;
        each.height = h;
      }
    }

    ctx.setTransform(density, 0, 0, density, 0, 0);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, width, height);
    drawDots(ctx, camera, width, height);

    const lives = [...scene.live.values()];
    const dragged = new Map(lives.flatMap((live) => (live.kind === 'place' ? [[live.id, live.box] as const] : [])));
    for (const item of scene.items.values()) {
      if (item.kind === 'picture') this.drawPicture(ctx, item, dragged.get(item.id) ?? item, camera);
    }

    this.redrawInk(scene, density);
    const strokes = lives.filter((live) => live.kind === 'stroke');
    let ink = this.ink;
    if (strokes.length > 0) {
      ink = this.mixed;
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clearRect(0, 0, canvas.width, canvas.height);
      ink.drawImage(this.ink.canvas, 0, 0);
      lookThrough(ink, camera, density);
      for (const stroke of strokes) drawStroke(ink, stroke, pathThrough(stroke.points));
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(ink.canvas, 0, 0);
    ctx.setTransform(density, 0, 0, density, 0, 0);

    const selected = scene.selected === null ? undefined : scene.items.get(scene.selected);
    if (selected?.kind === 'picture') drawSelection(ctx, dragged.get(selected.id) ?? selected, camera);
    for (const { number, name } of scene.people) {
      const cursor = scene.cursors.get(number);
      if (cursor) drawCursor(ctx, toScreen(camera, cursor), name);
    }
  }

  private redrawInk({ items, itemsVersion, camera }: Scene, density: number): void {
    const { ink } = this;
    const wanted = [itemsVersion, camera.x, camera.y, camera.zoom, ink.canvas.width, ink.canvas.height].join();
    if (wanted === this.inkIsFor) return;
    this.inkIsFor = wanted;
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, ink.canvas.width, ink.canvas.height);
    lookThrough(ink, camera, density);
    for (const item of items.values()) {
      if (item.kind !== 'stroke') continue;
      let path = this.paths.get(item.points);
      if (!path) {
        path = pathThrough(item.points);
        this.paths.set(item.points, path);
      }
      drawStroke(ink, item, path);
    }
  }

  private drawPicture(ctx: CanvasRenderingContext2D, { file }: Picture, box: Box, camera: Camera): void {
    const { x, y } = toScreen(camera, box);
    const width = box.width * camera.zoom;
    const height = box.height * camera.zoom;
    const picture = this.load(file);
    if (picture.complete && picture.naturalWidth > 0) {
      ctx.drawImage(picture, x, y, width, height);
    } else {
      ctx.fillStyle = DOTS;
      ctx.fillRect(x, y, width, height);
    }
  }

  private load(file: string): HTMLImageElement {
    let picture = this.pictures.get(file);
    if (!picture) {
      picture = new Image();
      picture.onload = this.onPictureLoaded;
      picture.src = this.fileUrl(file);
      this.pictures.set(file, picture);
    }
    return picture;
  }
}

function contextOf(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t draw on a canvas');
  return ctx;
}

const layer = () => contextOf(document.createElement('canvas'));

const lookThrough = (ctx: CanvasRenderingContext2D, { x, y, zoom }: Camera, density: number) => {
  const scale = zoom * density;
  ctx.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
};

/** Curves through the halfway points, which hides the corners between pointer readings. */
function pathThrough(points: number[]): Path2D {
  const path = new Path2D();
  const [startX = 0, startY = 0] = points;
  path.moveTo(startX, startY);
  for (let i = 2; i + 3 < points.length; i += 2) {
    const [x = 0, y = 0, nextX = 0, nextY = 0] = points.slice(i, i + 4);
    path.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  }
  const [endX = startX, endY = startY] = points.slice(-2);
  path.lineTo(endX, endY);
  return path;
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Inked, path: Path2D): void {
  ctx.globalCompositeOperation = stroke.erase ? 'destination-out' : 'source-over';
  ctx.strokeStyle = stroke.colour;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.globalCompositeOperation = 'source-over';
}

function drawDots(ctx: CanvasRenderingContext2D, camera: Camera, width: number, height: number): void {
  let gap = DOT_GAP * camera.zoom;
  while (gap < 20) gap *= 2;
  const phase = (offset: number) => (((-offset * camera.zoom) % gap) + gap) % gap;
  ctx.fillStyle = DOTS;
  for (let x = phase(camera.x); x < width; x += gap) {
    for (let y = phase(camera.y); y < height; y += gap) ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
  }
}

function drawSelection(ctx: CanvasRenderingContext2D, box: Box, camera: Camera): void {
  const { x, y } = toScreen(camera, box);
  ctx.strokeStyle = SELECTION;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, box.width * camera.zoom, box.height * camera.zoom);
  ctx.fillStyle = PAPER;
  for (const corner of CORNERS) {
    const at = toScreen(camera, cornerOf(box, corner));
    ctx.fillRect(at.x - HANDLE, at.y - HANDLE, HANDLE * 2, HANDLE * 2);
    ctx.strokeRect(at.x - HANDLE, at.y - HANDLE, HANDLE * 2, HANDLE * 2);
  }
}

function drawCursor(ctx: CanvasRenderingContext2D, { x, y }: Point, name: string): void {
  ctx.fillStyle = colourFor(name);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 4.5, y + 16);
  ctx.lineTo(x + 8, y + 9.5);
  ctx.lineTo(x + 15, y + 8);
  ctx.closePath();
  ctx.fill();

  ctx.font = '550 13px "Archivo Variable", system-ui, sans-serif';
  const width = ctx.measureText(name).width + 12;
  ctx.beginPath();
  ctx.roundRect(x + 12, y + 16, width, 21, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name, x + 18, y + 31);
}
