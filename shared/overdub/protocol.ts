import { CELL_COUNT } from './sheet';
import { MAX_BPM, MIN_BPM, type Timing } from './timing';

export const MAX_CELLS_PER_EDIT = 256;

export interface Edit {
  /** Counts up from 1 for each client, so the room can spot one it has already applied. */
  n: number;
  cells: number[];
  on: boolean;
}

export type ClientMessage =
  | ({ type: 'edit' } & Edit)
  | { type: 'tempo'; bpm: number }
  | { type: 'cursor'; cell: number | null }
  | { type: 'ping'; sentAt: number };

export type ServerMessage =
  | {
      type: 'welcome';
      player: number;
      /** The last edit of yours that the room applied. */
      lastEdit: number;
      cells: number[];
      timing: Timing;
      players: number[];
    }
  | { type: 'edit'; player: number; n: number; cells: number[]; on: boolean }
  | { type: 'timing'; timing: Timing }
  | { type: 'players'; players: number[] }
  | { type: 'cursor'; player: number; cell: number | null }
  | { type: 'pong'; sentAt: number; roomTime: number };

const isCell = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < CELL_COUNT;

/** Anyone can open a socket and send anything, so nothing is trusted until it has been through here. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > 4096) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) return null;
  const message = data as Record<string, unknown>;

  switch (message.type) {
    case 'edit': {
      const { n, cells, on } = message;
      if (!Number.isSafeInteger(n) || (n as number) < 1 || typeof on !== 'boolean') return null;
      if (!Array.isArray(cells) || cells.length === 0 || cells.length > MAX_CELLS_PER_EDIT) return null;
      if (!cells.every(isCell)) return null;
      return { type: 'edit', n: n as number, cells, on };
    }
    case 'tempo': {
      const { bpm } = message;
      if (!Number.isInteger(bpm) || (bpm as number) < MIN_BPM || (bpm as number) > MAX_BPM) return null;
      return { type: 'tempo', bpm: bpm as number };
    }
    case 'cursor':
      return message.cell === null || isCell(message.cell) ? { type: 'cursor', cell: message.cell } : null;
    case 'ping':
      return typeof message.sentAt === 'number' ? { type: 'ping', sentAt: message.sentAt } : null;
    default:
      return null;
  }
}
