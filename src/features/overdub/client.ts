import { MAX_CELLS_PER_EDIT, type Edit, type ServerMessage } from '../../../shared/overdub/protocol';
import { paint, sheetFrom, type Sheet } from '../../../shared/overdub/sheet';
import type { Timing } from '../../../shared/overdub/timing';
import { RoomClock } from './clock';
import type { Connect, Connection } from './connection';

const SEND_EVERY_MS = 50;
const FIRST_PINGS = 6;
const PING_GAP_MS = 150;
const PING_EVERY_MS = 20_000;
const TRIES_BEFORE_FALLBACK = 2;

type Status = 'connecting' | 'online' | 'offline';

/**
 * One player's copy of a room.
 *
 * `confirmed` is the sheet as the room last described it. `pending` is what this
 * player has drawn that the room hasn't confirmed. What you see is always the
 * second painted over the first, so drawing never waits for the network and
 * everyone still ends up with the same sheet.
 */
export class RoomClient {
  status: Status = 'connecting';
  player: number | null = null;
  players: number[] = [];
  timing: Timing | null = null;
  usingFallback = false;
  view: Sheet = sheetFrom([]);
  readonly cursors = new Map<number, number>();
  readonly clock = new RoomClock();

  private readonly clientId = crypto.randomUUID();
  private confirmed: Sheet = sheetFrom([]);
  private pending: (Edit & { sent: boolean })[] = [];
  private nextEdit = 1;
  private strokes: { cells: number[]; on: boolean }[] = [];

  private connect: Connect;
  private readonly fallback: Connect | undefined;
  private connection: Connection | null = null;
  private failures = 0;
  private stopped = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private flushing = false;
  private readonly listeners = new Set<() => void>();
  /** Goes up on every change, which is how React knows to look again. */
  version = 0;

  constructor(connect: Connect, fallback?: Connect) {
    this.connect = connect;
    this.fallback = fallback;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  start(): void {
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.connection?.close();
    this.connection = null;
    this.status = 'offline';
    this.cursors.clear();
    this.changed();
  }

  get pendingCells(): number {
    return this.pending.reduce((total, { cells }) => total + cells.length, 0);
  }

  /** Everything painted until the next call is undone together. */
  beginStroke(on: boolean): void {
    this.strokes.push({ cells: [], on });
    if (this.strokes.length > 100) this.strokes.shift();
  }

  paint(cells: number[], on: boolean): void {
    const changed = cells.filter((cell) => Boolean(this.view[cell]) !== on);
    if (changed.length === 0) return;
    this.strokes.at(-1)?.cells.push(...changed);
    this.edit(changed, on);
  }

  undo(): void {
    const stroke = this.strokes.pop();
    if (!stroke) return;
    // Leave alone anything someone else has changed since.
    const mine = stroke.cells.filter((cell) => Boolean(this.view[cell]) === stroke.on);
    if (mine.length > 0) this.edit(mine, !stroke.on);
  }

  setTempo(bpm: number): void {
    this.connection?.send({ type: 'tempo', bpm });
  }

  moveCursor(cell: number | null): void {
    if (this.status === 'online') this.connection?.send({ type: 'cursor', cell });
  }

  private edit(cells: number[], on: boolean): void {
    const last = this.pending.at(-1);
    if (last && !last.sent && last.on === on && last.cells.length + cells.length <= MAX_CELLS_PER_EDIT) {
      last.cells.push(...cells);
    } else {
      for (let i = 0; i < cells.length; i += MAX_CELLS_PER_EDIT) {
        this.pending.push({ n: this.nextEdit++, cells: cells.slice(i, i + MAX_CELLS_PER_EDIT), on, sent: false });
      }
    }
    paint(this.view, cells, on);
    this.changed();
    this.flushSoon();
  }

  /** A fast drag crosses many cells, so they are collected and sent a few times a second. */
  private flushSoon(): void {
    if (this.flushing) return;
    this.flushing = true;
    this.after(SEND_EVERY_MS, () => {
      this.flushing = false;
      this.flush();
    });
  }

  private flush(): void {
    if (this.status !== 'online') return;
    for (const edit of this.pending) {
      if (edit.sent) continue;
      edit.sent = true;
      this.connection?.send({ type: 'edit', n: edit.n, cells: edit.cells, on: edit.on });
    }
  }

  private open(): void {
    this.status = 'connecting';
    this.changed();
    const connection: Connection = this.connect(this.clientId, {
      message: (message) => { if (connection === this.connection) this.receive(message); },
      close: () => { if (connection === this.connection) this.lost(); },
    });
    this.connection = connection;
  }

  private lost(): void {
    this.connection = null;
    this.status = 'offline';
    this.clearTimers();
    this.cursors.clear();
    this.changed();
    if (this.stopped) return;

    this.failures++;
    if (this.fallback && this.player === null && this.failures >= TRIES_BEFORE_FALLBACK) {
      this.connect = this.fallback;
      this.usingFallback = true;
      this.failures = 0;
      this.open();
      return;
    }
    // Wait longer each time, by a random amount, so that a room full of people
    // doesn't come back all at once.
    const longest = Math.min(10_000, 400 * 2 ** this.failures);
    this.after(longest * (0.5 + Math.random() / 2), () => { this.open(); });
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.failures = 0;
        this.status = 'online';
        this.player = message.player;
        this.players = message.players;
        this.timing = message.timing;
        this.confirmed = sheetFrom(message.cells);
        this.pending = this.pending
          .filter(({ n }) => n > message.lastEdit)
          .map((edit) => ({ ...edit, sent: false }));
        this.rebuild();
        this.flush();
        this.ping(FIRST_PINGS);
        break;
      case 'edit':
        paint(this.confirmed, message.cells, message.on);
        if (message.player === this.player) this.pending = this.pending.filter(({ n }) => n > message.n);
        this.rebuild();
        break;
      case 'timing':
        this.timing = message.timing;
        break;
      case 'players':
        this.players = message.players;
        for (const player of this.cursors.keys()) {
          if (!message.players.includes(player)) this.cursors.delete(player);
        }
        break;
      case 'cursor':
        if (message.cell === null) this.cursors.delete(message.player);
        else this.cursors.set(message.player, message.cell);
        return;
      case 'pong':
        this.clock.add(message.sentAt, message.roomTime, performance.now());
    }
    this.changed();
  }

  private rebuild(): void {
    this.view = this.confirmed.slice();
    for (const { cells, on } of this.pending) paint(this.view, cells, on);
  }

  private ping(remaining: number): void {
    this.connection?.send({ type: 'ping', sentAt: performance.now() });
    this.after(remaining > 1 ? PING_GAP_MS : PING_EVERY_MS, () => { this.ping(remaining - 1); });
  }

  private after(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private clearTimers(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.flushing = false;
  }

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}
