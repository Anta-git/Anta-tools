import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cellAt, DRUMS, LAYERS, positionOf, rowsIn, STEPS, type Position } from '../../../shared/overdub/sheet';
import { stepsElapsed, wrapStep } from '../../../shared/overdub/timing';
import type { RoomClient } from './client';
import { drawSheet, layoutFor, makeGrain, playerColour, positionAt } from './draw';

interface SheetCanvasProps {
  client: RoomClient;
  /** Index of the chosen ink in LAYERS. */
  ink: number;
  playing: boolean;
  label: string;
  onNote?: (position: Position) => void;
}

const CURSOR_EVERY_MS = 80;
const drumNames = ['hat', 'snare', 'kick'];

const describe = ({ layer, row, step }: Position, on: boolean) => {
  const name = layer === DRUMS ? (drumNames[row] ?? '') : `${LAYERS[layer] ?? ''}, row ${(row + 1).toString()}`;
  return `${name}, step ${(step + 1).toString()}, ${on ? 'filled' : 'empty'}`;
};

export default function SheetCanvas({ client, ink, playing, label, onNote }: SheetCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The stroke being drawn: whether it adds or removes, and the last cell it touched. */
  const stroke = useRef<{ on: boolean; last: Position } | null>(null);
  const cursorSentAt = useRef(0);
  const [keyboard, setKeyboard] = useState<Position | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const grain = makeGrain(ctx);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;

    const draw = () => {
      frame = requestAnimationFrame(draw);
      const { clientWidth: width, clientHeight: height } = canvas;
      const scale = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      const { timing, clock, view, cursors } = client;
      const showPlayhead = playing && timing && clock.synced;
      drawSheet(ctx, layoutFor(width, height), {
        sheet: view,
        playhead: showPlayhead ? wrapStep(stepsElapsed(timing, clock.roomTime(performance.now()))) : null,
        cursors: [
          ...[...cursors].map(([player, cell]) => ({ position: positionOf(cell), colour: playerColour(player) })),
          ...(keyboard ? [{ position: keyboard, colour: playerColour(client.player ?? 1) }] : []),
        ],
        swell: !calm.matches,
      }, grain);
    };
    draw();
    return () => { cancelAnimationFrame(frame); };
  }, [client, playing, keyboard]);

  const locate = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return positionAt(layoutFor(box.width, box.height), event.clientX - box.left, event.clientY - box.top, ink);
  };

  const put = (positions: Position[], on: boolean) => {
    const fresh = positions.filter((position) => Boolean(client.view[cellAt(position)]) !== on);
    client.paint(fresh.map(cellAt), on);
    const newest = fresh.at(-1);
    if (on && newest) onNote?.(newest);
  };

  const pointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setKeyboard(null);
    const position = locate(event);
    // Starting on an empty cell draws. Starting on a filled one rubs out.
    const on = !client.view[cellAt(position)];
    client.beginStroke(on);
    stroke.current = { on, last: position };
    put([position], on);
  };

  const pointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const position = locate(event);
    const now = performance.now();
    if (now - cursorSentAt.current > CURSOR_EVERY_MS) {
      cursorSentAt.current = now;
      client.moveCursor(cellAt(position));
    }
    if (!stroke.current) return;
    // Stay on the side of the sheet where the stroke began.
    const { on, last } = stroke.current;
    if ((position.layer === DRUMS) !== (last.layer === DRUMS)) return;
    put(cellsBetween(last, position), on);
    stroke.current.last = position;
  };

  const keyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    const from = keyboard ?? { layer: ink, row: 0, step: 0 };
    const to = moveByKey(from, event.key, ink);
    if (to) {
      event.preventDefault();
      setKeyboard(to);
      client.moveCursor(cellAt(to));
      setAnnouncement(describe(to, Boolean(client.view[cellAt(to)])));
    } else if (event.key === 'Enter' && keyboard) {
      event.preventDefault();
      const on = !client.view[cellAt(keyboard)];
      client.beginStroke(on);
      put([keyboard], on);
      setAnnouncement(describe(keyboard, on));
    }
  };

  return (
    <>
      <canvas
        ref={canvasRef}
        tabIndex={0}
        role="application"
        aria-label={`${label}. Move with the arrow keys and press Enter to fill or clear a cell.`}
        className="block h-full w-full cursor-crosshair touch-none rounded-[3px]"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={() => { stroke.current = null; }}
        onPointerCancel={() => { stroke.current = null; }}
        onPointerLeave={() => { client.moveCursor(null); }}
        onKeyDown={keyDown}
        onBlur={() => { setKeyboard(null); }}
      />
      <p aria-live="polite" className="sr-only">{announcement}</p>
    </>
  );
}

/** A fast pointer skips cells, so fill in the straight line it took. */
function cellsBetween(from: Position, to: Position): Position[] {
  const distance = Math.max(Math.abs(to.step - from.step), Math.abs(to.row - from.row));
  return Array.from({ length: distance }, (_, i) => {
    const t = (i + 1) / distance;
    return {
      layer: to.layer,
      row: Math.round(from.row + (to.row - from.row) * t),
      step: Math.round(from.step + (to.step - from.step) * t),
    };
  });
}

function moveByKey(from: Position, key: string, ink: number): Position | null {
  const { row, step } = from;
  const layer = from.layer === DRUMS ? DRUMS : ink;
  switch (key) {
    case 'ArrowLeft': return { layer, row, step: Math.max(0, step - 1) };
    case 'ArrowRight': return { layer, row, step: Math.min(STEPS - 1, step + 1) };
    case 'ArrowUp':
      if (row > 0) return { layer, row: row - 1, step };
      return layer === DRUMS ? { layer: ink, row: rowsIn(ink) - 1, step } : { layer, row, step };
    case 'ArrowDown':
      if (row < rowsIn(layer) - 1) return { layer, row: row + 1, step };
      return layer === DRUMS ? { layer, row, step } : { layer: DRUMS, row: 0, step };
    default: return null;
  }
}
