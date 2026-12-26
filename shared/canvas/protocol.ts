import type { Box, Change, Item } from './model';

/** Checked by the page so it can explain them, and by the server because pages can lie. */
export const LIMITS = {
  people: 20,
  items: 5000,
  pictures: 60,
  pictureBytes: 1_500_000,
  /** Drawings and pictures together. A canvas lives in the server's memory, and that's 128 MB. */
  canvasBytes: 20_000_000,
  pointsPerStroke: 2000,
  itemsAtOnce: 100,
  chatLength: 500,
  chatKept: 200,
  coordinate: 100_000,
} as const;

export interface ChatLine {
  name: string;
  text: string;
  sentAt: number;
}

export type Action = Change | { do: 'say'; text: string };

/** Part of a stroke or a drag that's still going on. It's shown to others but never saved. */
export type Live =
  | { kind: 'stroke'; id: string; colour: string; erase: boolean; width: number; points: number[] }
  | { kind: 'place'; id: string; box: Box };

export interface Person {
  /** Which connection this is. Two tabs in one browser share a name but not a number. */
  number: number;
  name: string;
}

export type ClientMessage =
  /** `n` counts up from 1 for each client, so the room can spot one it has already handled. */
  | { type: 'edit'; n: number; action: Action }
  | { type: 'live'; live: Live | null }
  | { type: 'cursor'; x: number; y: number };

export type ServerMessage =
  /** `fresh` means nobody has done anything here since the server made it, so it wants any copy you have. */
  | { type: 'welcome'; you: Person; lastEdit: number; people: Person[]; chat: ChatLine[]; fresh: boolean }
  /** The items follow the welcome in several messages, because a busy canvas is too big for one. */
  | { type: 'items'; items: Item[]; done: boolean }
  | { type: 'change'; from: number; n: number; change: Change }
  | { type: 'chat'; from: number; n: number; line: ChatLine }
  /** Sent only to whoever made the edit. */
  | { type: 'refused'; n: number; reason: string }
  | { type: 'people'; people: Person[] }
  | { type: 'live'; from: number; live: Live | null }
  | { type: 'cursor'; from: number; x: number; y: number };

/** A page sends PING to find out whether its connection still works. */
export const PING = 'ping';
export const PONG = 'pong';

type Fields = Record<string, unknown>;

const ID = /^[a-z0-9-]{8,40}$/;
const COLOUR = /^#[0-9a-f]{6}$/;
const MAX_MESSAGE = 300_000;

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null;
const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);
const isCoordinate = (value: unknown): value is number =>
  typeof value === 'number' && Math.abs(value) <= LIMITS.coordinate;
const isLength = (value: unknown): value is number => isCoordinate(value) && value >= 1;

function parseBox(value: unknown): Box | null {
  if (!isFields(value)) return null;
  const { x, y, width, height } = value;
  return isCoordinate(x) && isCoordinate(y) && isLength(width) && isLength(height) ? { x, y, width, height } : null;
}

function parseStroke(value: Fields): Omit<Extract<Item, { kind: 'stroke' }>, 'kind'> | null {
  const { id, colour, erase, width, points } = value;
  if (!isId(id) || typeof colour !== 'string' || !COLOUR.test(colour) || typeof erase !== 'boolean') return null;
  if (!isLength(width) || width > 400) return null;
  if (!Array.isArray(points) || points.length < 2 || points.length % 2 !== 0) return null;
  if (points.length > LIMITS.pointsPerStroke * 2 || !points.every(isCoordinate)) return null;
  return { id, colour, erase, width, points };
}

function parseItem(value: unknown): Item | null {
  if (!isFields(value)) return null;
  if (value.kind === 'stroke') {
    const stroke = parseStroke(value);
    return stroke && { kind: 'stroke', ...stroke };
  }
  const box = parseBox(value);
  if (value.kind !== 'picture' || !box || !isId(value.id) || !isId(value.file)) return null;
  return { kind: 'picture', id: value.id, file: value.file, ...box };
}

function parseAction(value: unknown): Action | null {
  if (!isFields(value)) return null;
  switch (value.do) {
    case 'add': {
      const item = parseItem(value.item);
      return item && { do: 'add', item };
    }
    case 'bring': {
      if (!Array.isArray(value.items) || value.items.length > LIMITS.itemsAtOnce) return null;
      const items = value.items.map(parseItem);
      return items.every((item) => item !== null) ? { do: 'bring', items } : null;
    }
    case 'place': {
      const box = parseBox(value.box);
      return box && isId(value.id) ? { do: 'place', id: value.id, box } : null;
    }
    case 'remove':
      return isId(value.id) ? { do: 'remove', id: value.id } : null;
    case 'say': {
      const text = typeof value.text === 'string' ? value.text.trim() : '';
      return text && text.length <= LIMITS.chatLength ? { do: 'say', text } : null;
    }
    default:
      return null;
  }
}

function parseLive(value: unknown): Live | null {
  if (!isFields(value)) return null;
  if (value.kind === 'stroke') {
    const stroke = parseStroke(value);
    return stroke && { kind: 'stroke', ...stroke };
  }
  const box = parseBox(value.box);
  return value.kind === 'place' && box && isId(value.id) ? { kind: 'place', id: value.id, box } : null;
}

/** Anyone can open a socket and send anything, so nothing is used until it has been through here. */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > MAX_MESSAGE) return null;
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isFields(message)) return null;

  switch (message.type) {
    case 'edit': {
      const { n } = message;
      const action = parseAction(message.action);
      return action && typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? { type: 'edit', n, action } : null;
    }
    case 'live': {
      if (message.live === null) return { type: 'live', live: null };
      const live = parseLive(message.live);
      return live && { type: 'live', live };
    }
    case 'cursor': {
      const { x, y } = message;
      return isCoordinate(x) && isCoordinate(y) ? { type: 'cursor', x, y } : null;
    }
    default:
      return null;
  }
}
