/**
 * A room, with no networking in it. It decides the order of edits and owns the
 * clock. On the server a Durable Object runs it over WebSockets. The tests, and
 * the page when it can't reach a server, run the same class in memory.
 */
import { parseClientMessage, type ServerMessage } from './protocol';
import { filledCells, paint, sheetFrom, type Sheet } from './sheet';
import { STARTER_BPM, starterCells } from './starter';
import { retime, type Timing } from './timing';

export const MAX_PLAYERS = 12;
const REMEMBERED_CLIENTS = 100;
/** Clients ping every 20 seconds, but a browser may stretch that to a minute in a background tab. */
const SILENT_MS = 150_000;
const BURST = 120;
const MESSAGES_PER_SECOND = 40;

export interface Member {
  /** Secret to the client that made it. Other players only ever see `player`. */
  clientId: string;
  player: number;
  /** When the room last had a ping from them. */
  seenAt: number;
}

export interface SavedRoom {
  cells: number[];
  timing: Timing;
  /** The last edit applied for each client, most recently active last. */
  lastEdits: [clientId: string, n: number][];
}

/** What a room needs from whatever is hosting it. */
export interface Host<Connection extends object> {
  now: () => number;
  members: () => [Connection, Member][];
  attach: (connection: Connection, member: Member) => void;
  send: (connection: Connection, message: ServerMessage) => void;
  disconnect: (connection: Connection, reason: string) => void;
  save: (room: SavedRoom) => void;
}

export class Room<Connection extends object> {
  private readonly host: Host<Connection>;
  private readonly sheet: Sheet;
  private readonly lastEdits: Map<string, number>;
  private readonly allowance = new WeakMap<Connection, { left: number; at: number }>();
  private timing: Timing;

  constructor(host: Host<Connection>, saved?: SavedRoom) {
    this.host = host;
    this.sheet = sheetFrom(saved?.cells ?? starterCells);
    this.timing = saved?.timing ?? { bpm: STARTER_BPM, epoch: host.now() };
    this.lastEdits = new Map(saved?.lastEdits);
    // Saved straight away so that the loop keeps its place if the room is unloaded and comes back.
    if (!saved) this.save();
  }

  join(connection: Connection, clientId: string): void {
    // Someone who lost their connection can be back before the old one is noticed to be dead.
    this.drop((member) => member.clientId === clientId || this.isSilent(member));
    const taken = new Set(this.players());
    if (taken.size >= MAX_PLAYERS) {
      this.host.disconnect(connection, 'This room is full');
      return;
    }
    let player = 1;
    while (taken.has(player)) player++;
    this.host.attach(connection, { clientId, player, seenAt: this.host.now() });

    this.host.send(connection, {
      type: 'welcome',
      player,
      lastEdit: this.lastEdits.get(clientId) ?? 0,
      cells: filledCells(this.sheet),
      timing: this.timing,
      players: this.players(),
    });
    this.broadcast({ type: 'players', players: this.players() }, connection);
  }

  leave(connection: Connection): void {
    this.broadcast({ type: 'players', players: this.players(connection) }, connection);
  }

  receive(connection: Connection, member: Member, raw: string): void {
    const { clientId, player } = member;
    if (!this.withinLimit(connection)) {
      this.host.disconnect(connection, 'Too many messages');
      return;
    }
    const message = parseClientMessage(raw);
    if (!message) return;

    switch (message.type) {
      case 'edit': {
        // A client that lost its connection resends whatever wasn't confirmed. Some
        // of that may have arrived the first time, and must not be applied twice.
        const { n, cells, on } = message;
        if (n <= (this.lastEdits.get(clientId) ?? 0)) return;
        paint(this.sheet, cells, on);
        this.remember(clientId, n);
        this.save();
        this.broadcast({ type: 'edit', player, n, cells, on });
        return;
      }
      case 'tempo':
        this.timing = retime(this.timing, message.bpm, this.host.now());
        this.save();
        this.broadcast({ type: 'timing', timing: this.timing });
        return;
      case 'cursor':
        this.broadcast({ type: 'cursor', player, cell: message.cell }, connection);
        return;
      case 'ping':
        this.host.attach(connection, { ...member, seenAt: this.host.now() });
        if (this.drop((other) => this.isSilent(other))) {
          this.broadcast({ type: 'players', players: this.players() });
        }
        this.host.send(connection, { type: 'pong', sentAt: message.sentAt, roomTime: this.host.now() });
    }
  }

  private players(except?: Connection): number[] {
    return this.host.members()
      .filter(([connection]) => connection !== except)
      .map(([, { player }]) => player)
      .sort((a, b) => a - b);
  }

  private isSilent({ seenAt }: Member): boolean {
    return this.host.now() - seenAt > SILENT_MS;
  }

  private drop(unwanted: (member: Member) => boolean): boolean {
    const dropped = this.host.members().filter(([, member]) => unwanted(member));
    for (const [connection] of dropped) this.host.disconnect(connection, 'Replaced or gone quiet');
    return dropped.length > 0;
  }

  private broadcast(message: ServerMessage, except?: Connection): void {
    for (const [connection] of this.host.members()) {
      if (connection !== except) this.host.send(connection, message);
    }
  }

  private remember(clientId: string, n: number): void {
    this.lastEdits.delete(clientId);
    this.lastEdits.set(clientId, n);
    for (const oldest of this.lastEdits.keys()) {
      if (this.lastEdits.size <= REMEMBERED_CLIENTS) break;
      this.lastEdits.delete(oldest);
    }
  }

  private save(): void {
    this.host.save({ cells: filledCells(this.sheet), timing: this.timing, lastEdits: [...this.lastEdits] });
  }

  /** A token bucket: short bursts are fine, a flood is not. */
  private withinLimit(connection: Connection): boolean {
    const now = this.host.now();
    const last = this.allowance.get(connection) ?? { left: BURST, at: now };
    const left = Math.min(BURST, last.left + ((now - last.at) / 1000) * MESSAGES_PER_SECOND) - 1;
    this.allowance.set(connection, { left, at: now });
    return left >= 0;
  }
}
