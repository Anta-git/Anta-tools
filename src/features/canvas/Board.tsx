import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import type { Box } from '../../../shared/canvas/model';
import type { CanvasClient } from './client';
import {
  boundsOf, cameraFor, cornerAt, pan, pictureAt, resize, toCanvas, zoomAt, type Camera, type Corner, type Point,
} from './geometry';
import { HANDLE, Painter } from './painter';
import { shrink } from './shrink';

type Tool = 'pen' | 'eraser' | 'select';

const tools: { name: Tool; label: string; key: string }[] = [
  { name: 'pen', label: 'Pen', key: 'p' },
  { name: 'eraser', label: 'Eraser', key: 'e' },
  { name: 'select', label: 'Move', key: 'v' },
];
const COLOURS: [name: string, value: string][] = [
  ['Black', '#16202a'], ['Red', '#d92d20'], ['Orange', '#f08c00'], ['Yellow', '#ffd43b'],
  ['Green', '#2b8a3e'], ['Blue', '#1c6fd4'], ['Purple', '#8a3ffc'], ['Pink', '#f06595'],
];
const WIDTHS: [name: string, value: number][] = [['Thin', 3], ['Medium', 7], ['Thick', 18]];
const ERASER_SCALE = 3;
const CURSOR_EVERY_MS = 60;

type Gesture =
  | { kind: 'draw' }
  | { kind: 'pan'; last: Point }
  | { kind: 'move'; id: string; box: Box; from: Point }
  | { kind: 'resize'; id: string; box: Box; corner: Corner }
  | { kind: 'pinch'; middle: Point; distance: number };

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

const pictureIn = (files: Iterable<File>) => [...files].find(({ type }) => type.startsWith('image/'));

export default function Board({ client }: { client: CanvasClient }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camera = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const fingers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const spaceHeld = useRef(false);
  const cursorSentAt = useRef(0);

  const [tool, setTool] = useState<Tool>('pen');
  const [colour, setColour] = useState('#16202a');
  const [width, setWidth] = useState(7);
  const [picked, setSelected] = useState<string | null>(null);
  const selected = tool === 'select' ? picked : null;

  // Drawn outside React: a repaint per frame at most, and only when something changed.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let picturesLoaded = 0;
    const painter = new Painter(canvas, (file) => client.backend.fileUrl(file), () => { picturesLoaded++; });
    let painted = '';
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { x, y, zoom } = camera.current;
      const { clientWidth, clientHeight } = canvas;
      const now = [
        client.version, picturesLoaded, x, y, zoom, clientWidth, clientHeight, window.devicePixelRatio,
      ].join();
      if (now === painted) return;
      painted = now;
      const { items, itemsVersion, live, cursors, people } = client;
      painter.paint({ items, itemsVersion, live, cursors, people, camera: camera.current, selected });
    };
    draw();
    return () => { cancelAnimationFrame(frame); };
  }, [client, selected]);

  const showEverything = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { clientWidth, clientHeight } = canvas;
    const bounds = boundsOf(client.items);
    camera.current = bounds
      ? cameraFor(bounds, clientWidth, clientHeight)
      : { x: -clientWidth / 2, y: -clientHeight / 2, zoom: 1 };
  }, [client]);

  // Start by looking at whatever is already on the canvas.
  useEffect(() => {
    let done = false;
    const look = () => {
      if (done || client.status !== 'online') return;
      done = true;
      showEverything();
    };
    look();
    return client.subscribe(look);
  }, [client, showEverything]);

  const zoomBy = (factor: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    camera.current = zoomAt(camera.current, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, factor);
  };

  const addPicture = useCallback(async (file: File, at?: Point) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    client.showNotice('Adding picture…');
    try {
      const picture = await shrink(file);
      const view = camera.current;
      const middle = at ?? toCanvas(view, { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 });
      const fit = Math.min(
        1,
        (canvas.clientWidth * 0.6) / view.zoom / picture.width,
        (canvas.clientHeight * 0.6) / view.zoom / picture.height,
      );
      const size = { width: Math.max(1, picture.width * fit), height: Math.max(1, picture.height * fit) };
      const id = await client.addPicture(picture.blob, {
        x: middle.x - size.width / 2, y: middle.y - size.height / 2, ...size,
      });
      setTool('select');
      setSelected(id);
      client.showNotice('');
    } catch (error) {
      client.showNotice(error instanceof Error ? error.message : 'That didn’t work.');
    }
  }, [client]);

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = pictureIn(event.clipboardData?.files ?? []);
      if (!file) return;
      event.preventDefault();
      void addPicture(file);
    };
    const keyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y')) {
        event.preventDefault();
        if (key === 'y' || event.shiftKey) client.redo();
        else client.undo();
      } else if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      } else if ((key === 'delete' || key === 'backspace') && selected) {
        event.preventDefault();
        client.remove(selected);
        setSelected(null);
      } else if (key === ' ' && event.target === canvasRef.current) {
        event.preventDefault();
        spaceHeld.current = true;
      } else {
        const chosen = tools.find((each) => each.key === key);
        if (chosen) setTool(chosen.name);
      }
    };
    const keyUp = (event: KeyboardEvent) => { if (event.key === ' ') spaceHeld.current = false; };
    window.addEventListener('paste', paste);
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    return () => {
      window.removeEventListener('paste', paste);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
    };
  }, [client, selected, addPicture]);

  // React's own wheel handler can't stop the page from scrolling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      camera.current = event.ctrlKey || event.metaKey
        ? zoomAt(camera.current, { x: event.offsetX, y: event.offsetY }, Math.exp(-event.deltaY / 200))
        : pan(camera.current, -event.deltaX, -event.deltaY);
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => { canvas.removeEventListener('wheel', wheel); };
  }, []);

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const box = canvasRef.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };

  const pinch = (): Gesture | null => {
    if (fingers.current.size !== 2) return null;
    const [a = { x: 0, y: 0 }, b = { x: 0, y: 0 }] = fingers.current.values();
    return {
      kind: 'pinch',
      middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  };

  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const screen = pointOf(event);
    const point = toCanvas(camera.current, screen);

    if (event.pointerType === 'touch') {
      fingers.current.set(event.pointerId, screen);
      const two = pinch();
      if (two) {
        // The first finger looked like drawing until the second one landed.
        client.cancelLive();
        gesture.current = two;
        return;
      }
    }
    if (event.button === 1 || spaceHeld.current) {
      gesture.current = { kind: 'pan', last: screen };
      return;
    }
    if (event.button !== 0) return;

    if (tool !== 'select') {
      const erase = tool === 'eraser';
      // Sizes are on-screen sizes, so a thin pen is still thin when you've zoomed in.
      const onCanvas = Math.min(400, Math.max(1, (width * (erase ? ERASER_SCALE : 1)) / camera.current.zoom));
      client.beginStroke({ colour, erase, width: onCanvas }, point.x, point.y);
      gesture.current = { kind: 'draw' };
      return;
    }
    const current = selected === null ? undefined : client.items.get(selected);
    const reach = (HANDLE + (event.pointerType === 'touch' ? 16 : 6)) / camera.current.zoom;
    const corner = current?.kind === 'picture' ? cornerAt(current, point, reach) : null;
    if (current?.kind === 'picture' && corner) {
      gesture.current = { kind: 'resize', id: current.id, box: current, corner };
      return;
    }
    const picture = pictureAt(client.items, point);
    setSelected(picture?.id ?? null);
    gesture.current = picture
      ? { kind: 'move', id: picture.id, box: picture, from: point }
      : { kind: 'pan', last: screen };
  };

  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const screen = pointOf(event);
    const point = toCanvas(camera.current, screen);
    const active = gesture.current;
    if (fingers.current.has(event.pointerId)) fingers.current.set(event.pointerId, screen);

    if (active?.kind !== 'draw' && event.timeStamp - cursorSentAt.current > CURSOR_EVERY_MS) {
      cursorSentAt.current = event.timeStamp;
      client.moveCursor(point.x, point.y);
    }

    switch (active?.kind) {
      case 'draw': {
        // Browsers report one move per frame and keep the readings in between here.
        const readings = event.nativeEvent.getCoalescedEvents();
        for (const reading of readings.length > 0 ? readings : [event]) {
          const { x, y } = toCanvas(camera.current, pointOf(reading));
          client.extendStroke(x, y);
        }
        return;
      }
      case 'pan':
        camera.current = pan(camera.current, screen.x - active.last.x, screen.y - active.last.y);
        active.last = screen;
        return;
      case 'move': {
        const { x, y, width: w, height: h } = active.box;
        client.dragPicture(active.id, {
          x: x + point.x - active.from.x, y: y + point.y - active.from.y, width: w, height: h,
        });
        return;
      }
      case 'resize':
        client.dragPicture(active.id, resize(active.box, active.corner, point));
        return;
      case 'pinch': {
        const next = pinch();
        if (next?.kind !== 'pinch') return;
        const moved = pan(camera.current, next.middle.x - active.middle.x, next.middle.y - active.middle.y);
        camera.current = zoomAt(moved, next.middle, next.distance / active.distance);
        gesture.current = next;
      }
    }
  };

  const pointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId);
    const kind = gesture.current?.kind;
    gesture.current = null;
    if (kind === 'draw' || kind === 'move' || kind === 'resize') client.finishLive();
  };

  const pointerCancel = (event: PointerEvent<HTMLCanvasElement>) => {
    fingers.current.delete(event.pointerId);
    gesture.current = null;
    client.cancelLive();
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    const file = pictureIn(event.dataTransfer.files);
    if (file) void addPicture(file, toCanvas(camera.current, pointOf(event)));
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div role="toolbar" aria-label="Drawing" className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-3">
        <div role="group" aria-label="Tool" className="flex flex-wrap gap-1.5">
          {tools.map(({ name, label, key }) => (
            <button
              key={name}
              type="button"
              className="button"
              aria-pressed={tool === name}
              title={`${label} (${key.toUpperCase()})`}
              onClick={() => { setTool(name); }}
            >
              {label}
            </button>
          ))}
          <button type="button" className="button" onClick={() => { fileRef.current?.click(); }}>Add picture</button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const file = pictureIn(event.target.files ?? []);
              event.target.value = '';
              if (file) void addPicture(file);
            }}
          />
        </div>

        <div role="group" aria-label="Colour" className="flex gap-2">
          {COLOURS.map(([name, value]) => (
            <button
              key={value}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={colour === value}
              onClick={() => {
                setColour(value);
                setTool('pen');
              }}
              className={`size-7 rounded-full border border-line outline-2 outline-offset-2 ${colour === value ? 'outline-ink' : 'outline-transparent'}`}
              style={{ background: value }}
            />
          ))}
        </div>

        <div role="group" aria-label="Size" className="flex">
          {WIDTHS.map(([name, value]) => (
            <button
              key={value}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={width === value}
              onClick={() => { setWidth(value); }}
              className={`grid size-9 place-items-center rounded-[4px] ${width === value ? 'bg-line' : ''}`}
            >
              <span className="rounded-full bg-ink" style={{ width: value + 2, height: value + 2 }} />
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          <button type="button" className="button" disabled={!client.canUndo} onClick={() => { client.undo(); }}>Undo</button>
          <button type="button" className="button" disabled={!client.canRedo} onClick={() => { client.redo(); }}>Redo</button>
        </div>
      </div>

      <div
        className="relative min-h-0 flex-1 overflow-hidden rounded-[6px] border border-line"
        onDragOver={(event) => { event.preventDefault(); }}
        onDrop={drop}
      >
        <canvas
          ref={canvasRef}
          tabIndex={0}
          aria-label="Shared drawing"
          className={`absolute inset-0 h-full w-full touch-none ${tool === 'select' ? 'cursor-default' : 'cursor-crosshair'}`}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerCancel}
        />
        {client.status === 'online' && client.items.size === 0 && client.live.size === 0 && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center px-8 text-center text-lg text-[#52616f]">
            Draw something, or paste a picture.
          </p>
        )}
        <div className="absolute bottom-3 right-3 flex gap-1.5">
          {selected !== null && client.items.has(selected) && (
            <button
              type="button"
              className="button"
              onClick={() => {
                client.remove(selected);
                setSelected(null);
              }}
            >
              Delete picture
            </button>
          )}
          <button type="button" className="button" aria-label="Zoom out" onClick={() => { zoomBy(1 / 1.4); }}>−</button>
          <button type="button" className="button" aria-label="Zoom in" onClick={() => { zoomBy(1.4); }}>+</button>
          <button type="button" className="button" onClick={showEverything}>Fit</button>
        </div>
      </div>
    </div>
  );
}
