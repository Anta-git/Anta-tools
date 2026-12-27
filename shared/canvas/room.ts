/**
 * One canvas and the people on it, with no networking in it. It decides the
 * order of edits. On the server a Durable Object runs it over WebSockets. The
 * tests run the same class, and so does the page if it can't reach the server.
 *
 * Everything here is in memory and nothing is written down. If the server
 * loses it, the next page to connect hands its own copy back.
 */
import { apply, type Change, type Item, type Items } from './model';
import { nameFor } from './names';
import { LIMITS, parseClientMessage, type Action, type ChatLine, type Person, type ServerMessage } from './protocol';

const BURST = 150;
const MESSAGES_PER_SECOND = 50;
/** Clients ping every 20 seconds, but browsers can stretch that to a minute in a background tab. */
const SILENT_MS = 150_000;
/** Roughly what a coordinate and an item without any take up in memory. */
const COORDINATE_BYTES = 8;
const ITEM_BYTES = 200;

interface Member extends Person {
  /** Secret to the page that made it. Nobody else is told. */
  clientId: string;
  heardAt: number;
  /** Messages it can still send. Short bursts are fine, a flood is not. */
  allowance: number;
  allowanceAt: number;
}

/** What a room needs from whatever is running it. */
export interface Host<Connection extends object> {
  now: () => number;
  send: (connection: Connection, message: ServerMessage) => void;
  disconnect: (connection: Connection, reason: string) => void;
}

const sizeOf = (item: Item) => ITEM_BYTES + (item.kind === 'stroke' ? item.points.length * COORDINATE_BYTES : 0);

export class Room<Connection extends object> {
  readonly files = new Map<string, Blob>();
  private readonly host: Host<Connection>;
  private readonly members = new Map<Connection, Member>();
  private readonly items: Items = new Map();
  private readonly lastEdits = new Map<string, number>();
  private chat: ChatLine[] = [];
  private bytes = 0;
  private fresh = true;

  constructor(host: Host<Connection>) {
    this.host = host;
  }

  get isEmpty(): boolean { return this.members.size === 0; }

  join(connection: Connection, clientId: string, browserId: string): void {
    // Someone who lost their connection can be back before the old one is known to be dead.
    for (const [other, member] of this.members) if (member.clientId === clientId) this.drop(other, 'Replaced');
    this.dropSilent();

    const taken = new Set([...this.members.values()].map(({ number }) => number));
    if (taken.size >= LIMITS.people) {
      this.host.disconnect(connection, 'This canvas is full');
      return;
    }
    let number = 1;
    while (taken.has(number)) number++;
    const you = { number, name: nameFor(browserId) };
    const now = this.host.now();
    this.members.set(connection, { ...you, clientId, heardAt: now, allowance: BURST, allowanceAt: now });

    this.host.send(connection, {
      type: 'welcome',
      you,
      lastEdit: this.lastEdits.get(clientId) ?? 0,
      people: this.people(),
      chat: this.chat,
      fresh: this.fresh,
    });
    const items = [...this.items.values()];
    for (let sent = 0; sent === 0 || sent < items.length; sent += LIMITS.itemsAtOnce) {
      const next = sent + LIMITS.itemsAtOnce;
      this.host.send(connection, { type: 'items', items: items.slice(sent, next), done: next >= items.length });
    }
    this.broadcast({ type: 'people', people: this.people() }, connection);
  }

  /** False if they had already gone. */
  leave(connection: Connection): boolean {
    if (!this.members.delete(connection)) return false;
    this.broadcast({ type: 'people', people: this.people() });
    return true;
  }

  /** False if they aren't here. */
  heardFrom(connection: Connection): boolean {
    const member = this.members.get(connection);
    if (member) member.heardAt = this.host.now();
    return member !== undefined;
  }

  dropSilent(): void {
    for (const [connection, { heardAt }] of this.members) {
      if (this.host.now() - heardAt > SILENT_MS) this.drop(connection, 'Gone quiet');
    }
  }

  receive(connection: Connection, raw: string): void {
    const member = this.members.get(connection);
    if (!member) return;
    this.heardFrom(connection);
    if (!this.withinLimit(member)) {
      this.drop(connection, 'Too many messages');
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

  /** Only someone who's on the canvas can add files to it. Returns what's wrong, if anything. */
  addFile(clientId: string, id: string, file: Blob): string | null {
    if (![...this.members.values()].some((member) => member.clientId === clientId)) return 'Join the canvas first';
    if (this.files.has(id)) return null;
    const fits = () => this.files.size < LIMITS.pictures && this.bytes + file.size <= LIMITS.canvasBytes;
    if (!fits()) this.dropUnusedFiles();
    if (!fits()) return 'There’s no room left on this canvas for that picture';
    this.files.set(id, file);
    this.bytes += file.size;
    return null;
  }

  private edit(connection: Connection, { clientId, number, name }: Member, n: number, action: Action): void {
    // A client that lost its connection resends whatever wasn't confirmed. Some of
    // that may have arrived the first time, and must not be applied twice.
    if (n <= (this.lastEdits.get(clientId) ?? 0)) return;
    this.lastEdits.set(clientId, n);

    if (action.do === 'say') {
      const line = { name, text: action.text, sentAt: this.host.now() };
      this.chat = [...this.chat, line].slice(-LIMITS.chatKept);
      this.broadcast({ type: 'chat', from: number, n, line });
      return;
    }
    this.fresh = false;

    let problem: string | null = null;
    let change: Change = action;
    if (action.do === 'add') {
      problem = this.problemWith(action.item);
      if (!problem) this.bytes += sizeOf(action.item);
    } else if (action.do === 'bring') {
      const items: Item[] = [];
      for (const item of action.items) {
        if (this.items.has(item.id)) continue;
        const wrong = this.problemWith(item, items.length);
        problem ??= wrong;
        if (wrong) continue;
        items.push(item);
        this.bytes += sizeOf(item);
      }
      change = { do: 'bring', items };
    } else if (action.do === 'remove') {
      const item = this.items.get(action.id);
      if (item) this.bytes -= sizeOf(item);
    }

    if (!problem || change.do === 'bring') {
      apply(this.items, change);
      this.broadcast({ type: 'change', from: number, n, change });
    }
    if (problem) this.host.send(connection, { type: 'refused', n, reason: problem });
  }

  private problemWith(item: Item, alsoAdding = 0): string | null {
    if (this.items.size + alsoAdding >= LIMITS.items || this.bytes + sizeOf(item) > LIMITS.canvasBytes) {
      return 'This canvas is full. Start a new one to keep drawing.';
    }
    if (item.kind === 'picture' && !this.files.has(item.file)) return 'That picture is gone.';
    return null;
  }

  /** Left until the space is needed, so that undoing a delete nearly always works. */
  private dropUnusedFiles(): void {
    const used = new Set([...this.items.values()].flatMap((item) => (item.kind === 'picture' ? [item.file] : [])));
    for (const [id, { size }] of this.files) {
      if (used.has(id)) continue;
      this.files.delete(id);
      this.bytes -= size;
    }
  }

  private people(): Person[] {
    return [...this.members.values()]
      .map(({ number, name }) => ({ number, name }))
      .sort((a, b) => a.number - b.number);
  }

  private broadcast(message: ServerMessage, except?: Connection): void {
    for (const connection of this.members.keys()) {
      if (connection !== except) this.host.send(connection, message);
    }
  }

  private drop(connection: Connection, reason: string): void {
    this.leave(connection);
    this.host.disconnect(connection, reason);
  }

  private withinLimit(member: Member): boolean {
    const now = this.host.now();
    const earned = ((now - member.allowanceAt) / 1000) * MESSAGES_PER_SECOND;
    member.allowance = Math.min(BURST, member.allowance + earned) - 1;
    member.allowanceAt = now;
    return member.allowance >= 0;
  }
}
