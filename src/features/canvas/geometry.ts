import type { Box, Items, Picture } from '../../../shared/canvas/model';

export interface Point {
  x: number;
  y: number;
}

/** What part of the canvas is on screen: the canvas point at the top left, and the scale. */
export interface Camera extends Point {
  zoom: number;
}

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;

export const toCanvas = (camera: Camera, screen: Point): Point => ({
  x: camera.x + screen.x / camera.zoom,
  y: camera.y + screen.y / camera.zoom,
});

export const toScreen = (camera: Camera, point: Point): Point => ({
  x: (point.x - camera.x) * camera.zoom,
  y: (point.y - camera.y) * camera.zoom,
});

/** Zoom while keeping whatever is under `screen` where it is. */
export function zoomAt(camera: Camera, screen: Point, factor: number): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor));
  const fixed = toCanvas(camera, screen);
  return { x: fixed.x - screen.x / zoom, y: fixed.y - screen.y / zoom, zoom };
}

export const pan = (camera: Camera, dx: number, dy: number): Camera =>
  ({ ...camera, x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom });

/** A box that contains every item, or null for an empty canvas. */
export function boundsOf(items: Items): Box | null {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const include = (x: number, y: number) => {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  };
  for (const item of items.values()) {
    if (item.kind === 'picture') {
      include(item.x, item.y);
      include(item.x + item.width, item.y + item.height);
    } else if (!item.erase) {
      for (let i = 0; i < item.points.length; i += 2) include(item.points[i] ?? 0, item.points[i + 1] ?? 0);
    }
  }
  return left === Infinity ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

/** Centre a box on screen with some room around it, without blowing up small drawings. */
export function cameraFor(
  box: Box, width: number, height: number, { margin = 40, minZoom = MIN_ZOOM } = {},
): Camera {
  const zoom = Math.max(minZoom, Math.min(
    1,
    (width - margin * 2) / Math.max(1, box.width),
    (height - margin * 2) / Math.max(1, box.height),
  ));
  return {
    x: box.x + box.width / 2 - width / 2 / zoom,
    y: box.y + box.height / 2 - height / 2 / zoom,
    zoom,
  };
}

/** The picture on top at this point. */
export function pictureAt(items: Items, { x, y }: Point): Picture | null {
  let found: Picture | null = null;
  for (const item of items.values()) {
    if (item.kind === 'picture' && x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height) {
      found = item;
    }
  }
  return found;
}

export const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
export type Corner = (typeof CORNERS)[number];

export const cornerOf = (box: Box, corner: Corner): Point => ({
  x: corner.endsWith('w') ? box.x : box.x + box.width,
  y: corner.startsWith('n') ? box.y : box.y + box.height,
});

export const cornerAt = (box: Box, point: Point, reach: number): Corner | null =>
  CORNERS.find((corner) => {
    const { x, y } = cornerOf(box, corner);
    return Math.hypot(point.x - x, point.y - y) <= reach;
  }) ?? null;

const SMALLEST_SIDE = 16;

/** Drag a corner to a point. The opposite corner stays put and the picture keeps its shape. */
export function resize(box: Box, corner: Corner, to: Point): Box {
  const west = corner.endsWith('w');
  const north = corner.startsWith('n');
  const wanted = Math.max(
    (west ? box.x + box.width - to.x : to.x - box.x) / box.width,
    (north ? box.y + box.height - to.y : to.y - box.y) / box.height,
  );
  const scale = Math.max(wanted, SMALLEST_SIDE / Math.min(box.width, box.height));
  const width = box.width * scale;
  const height = box.height * scale;
  return {
    x: west ? box.x + box.width - width : box.x,
    y: north ? box.y + box.height - height : box.y,
    width,
    height,
  };
}
