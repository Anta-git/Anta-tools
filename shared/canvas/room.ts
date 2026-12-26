/**
 * One canvas and the people on it, with no networking in it. It decides the
 * order of edits. On the server a Durable Object runs it over WebSockets. The
 * tests run the same class in memory, and so does the page if it can't reach
 * the server.
 */
import { apply, type Change, type Item, type Items } from './model';
import { nameFor } from './names';
import { LIMITS, parseClientMessage, type Action, type ChatLine, type Person, type ServerMessage } from './protocol';

const BURST = 150;
const MESSAGES_PER_SECOND = 50;
const ITEMS_PER_MESSAGE = 100;
/** Clients ping every 20 seconds, but browsers can stretch that to a minute in a background tab. */
const SILENT_MS = 150_000;

export interface Member extends Person {
  /** Secret to the page that made it. Nobody else is told. */
  clientId: string;
}

/** What a room needs from whatever is running it. */
export interface Host<Connection extends object> {
  now: () => number;
  members: () => [Connection, Member][];
  /** When this connection was last heard from. */
  heardAt: (connection: Connection) => number;
  attach: (connection: Connection, member: Member) => void;
  send: (connection: Connection, message: ServerMessage) => void;
  disconnect: (connection: Connection, reason: string) => void;
}

/** Where a room is kept. Every edit is a small write, however full the canvas is. */
export interface Store {
  items: () => Item[];
  chat: () => ChatLine[];
  hasFile: (file: string) => boolean;
  lastEdit: (clientId: string) => number;
  setLastEdit: (clientId: string, n: number) => void;
  putItem: (item: Item) => void;
  removeItem: (id: string) => void;
  addChat: (line: ChatLine) => void;
}

export class Room<Connection extends object> {
  private readonly host: Host<Connection>;
  private readonly store: Store;
  private readonly items: Items;
  private readonly allowance = new WeakMap<Connection, { left: number; at: number }>();

  constructor(host: Host<Connection>, store: Store) {
    this.host = host;
    this.store = store;
    this.items = new Map(store.items().map((item) => [item.id, item]));
  }

  join(connection: Connection, clientId: string, browserId: string): void {
    // Someone who lost their connection can be back before the old one is known to be dead.
    this.drop(([other, member]) => member.clientId === clientId || this.isSilent(other));

    const taken = new Set(this.people().map(({ number }) => number));
    if (taken.size >= LIMITS.people) {
      this.host.disconnect(connection, 'This canvas is full');
      return;
    }
    let number = 1;
    while (taken.has(number)) number++;
    const you = { number, name: nameFor(browserId) };
    this.host.attach(connection, { ...you, clientId });

    this.host.send(connection, {
      type: 'welcome',
      you,
      lastEdit: this.store.lastEdit(clientId),
      people: this.people(),
      chat: this.store.chat(),
    });
    const items = [...this.items.values()];
    for (let sent = 0; sent === 0 || sent < items.length; sent += ITEMS_PER_MESSAGE) {
      const next = sent + ITEMS_PER_MESSAGE;
      this.host.send(connection, { type: 'items', items: items.slice(sent, next), done: next >= items.length });
    }
    this.broadcast({ type: 'people', people: this.people() }, connection);
  }

  leave(connection: Connection): void {
    this.broadcast({ type: 'people', people: this.people(connection) }, connection);
  }

  receive(connection: Connection, member: Member, raw: string): void {
    if (!this.withinLimit(connection)) {
      this.host.disconnect(connection, 'Too many messages');
      return;
    }
    const message = parseClientMessage(raw);
    switch (message?.type) {
      case 'edit':
        this.edit(connection, member, message.n, message.action);
        return;
      case 'live':
        this.broadcast({ type: 'live', from: member.number, live: message.live }, connection);
        return;
      case 'cursor':
        this.broadcast({ type: 'cursor', from: member.number, x: message.x, y: message.y }, connection);
    }
  }

  /** Files that nothing on the canvas uses any more. */
  isUsed(file: string): boolean {
    for (const item of this.items.values()) {
      if (item.kind === 'picture' && item.file === file) return true;
    }
    return false;
  }

  private edit(connection: Connection, { clientId, number, name }: Member, n: number, action: Action): void {
    // A client that lost its connection resends whatever wasn't confirmed. Some of
    // that may have arrived the first time, and must not be applied twice.
    if (n <= this.store.lastEdit(clientId)) return;
    this.store.setLastEdit(clientId, n);

    if (action.do === 'say') {
      const line = { name, text: action.text, sentAt: this.host.now() };
      this.store.addChat(line);
      this.broadcast({ type: 'chat', from: number, n, line });
      return;
    }
    const problem = this.problemWith(action);
    if (problem) {
      this.host.send(connection, { type: 'refused', n, reason: problem });
      return;
    }
    apply(this.items, action);
    if (action.do === 'remove') {
      this.store.removeItem(action.id);
    } else {
      const item = this.items.get(action.do === 'add' ? action.item.id : action.id);
      if (item) this.store.putItem(item);
    }
    this.broadcast({ type: 'change', from: number, n, change: action });
  }

  private problemWith(change: Change): string | null {
    if (change.do !== 'add') return null;
    if (this.items.size >= LIMITS.items) return 'This canvas is full. Start a new one to keep drawing.';
    if (change.item.kind === 'picture' && !this.store.hasFile(change.item.file)) return 'That picture is gone.';
    return null;
  }

  private people(except?: Connection): Person[] {
    return this.host.members()
      .filter(([connection]) => connection !== except)
      .map(([, { number, name }]) => ({ number, name }))
      .sort((a, b) => a.number - b.number);
  }

  private broadcast(message: ServerMessage, except?: Connection): void {
    for (const [connection] of this.host.members()) {
      if (connection !== except) this.host.send(connection, message);
    }
  }

  private isSilent(connection: Connection): boolean {
    return this.host.now() - this.host.heardAt(connection) > SILENT_MS;
  }

  private drop(unwanted: (entry: [Connection, Member]) => boolean): void {
    for (const [connection] of this.host.members().filter(unwanted)) {
      this.host.disconnect(connection, 'Replaced or gone quiet');
    }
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
