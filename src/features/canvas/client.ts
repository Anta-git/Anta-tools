import { apply, inverse, type Box, type Change, type Item, type Items, type Stroke } from '../../../shared/canvas/model';
import { LIMITS, type Action, type ChatLine, type Live, type Person, type ServerMessage } from '../../../shared/canvas/protocol';
import type { Backend, Connection, Ids } from './backend';

const SEND_LIVE_EVERY_MS = 40;
const PING_EVERY_MS = 20_000;
const PONG_WITHIN_MS = 10_000;
const TRIES_BEFORE_FALLBACK = 3;
const UNDO_STEPS = 200;
/** With nothing happening for this long, hang up. The server is paid for by the hour a canvas is open. */
const REST_AFTER_MS = 10 * 60_000;
/** Comfortably under the most the server will read in one message. */
const BRING_CHARS = 200_000;

export type PenStyle = Pick<Stroke, 'colour' | 'erase' | 'width'>;

interface PendingEdit {
  n: number;
  action: Action;
  sent: boolean;
}

/** A canvas and the pictures on it, as one page has them. */
export interface Copy {
  items: Item[];
  pictures: Map<string, Blob>;
}

/**
 * One person's copy of a canvas.
 *
 * `confirmed` is the canvas as the server last described it. `pending` is what
 * you've done that the server hasn't confirmed. You always see the second applied
 * on top of the first, so drawing never waits for the network, and everyone still
 * ends up with the same canvas.
 *
 * The server only has a canvas in memory. When it turns out to have lost it, this
 * hands back the copy it has, which is also how a saved canvas is opened.
 */
export class CanvasClient {
  status: 'connecting' | 'online' | 'offline' | 'resting' = 'connecting';
  you: Person | null = null;
  people: Person[] = [];
  notice = '';
  usingFallback = false;
  /** Whether you've changed anything since the last save. */
  unsaved = false;
  /** What to draw: confirmed and pending together. */
  items: Items = new Map();
  /** Goes up when `items` changes, so the painter knows when its copy is out of date. */
  itemsVersion = 0;
  /** Strokes and drags in progress, yours under 0 and everyone else's under their number. */
  readonly live = new Map<number, Live>();
  readonly cursors = new Map<number, { x: number; y: number }>();
  /** Goes up on every change, which is how React knows to look again. */
  version = 0;

  backend: Backend;
  private readonly pictures = new Map<string, Promise<Blob>>();
  private readonly fallback: Backend | undefined;
  private readonly ids: Ids;
  private confirmed: Items = new Map();
  private incoming: Item[] = [];
  private chatLines: ChatLine[] = [];
  private pending: PendingEdit[] = [];
  /** Pictures from our own copy that the server is still being sent. */
  private readonly owed: Items = new Map();
  private fresh = false;
  private savedIds: string[] = [];
  private activeAt = 0;
  private nextEdit = 1;
  private undoing: Change[] = [];
  private redoing: Change[] = [];

  private connection: Connection | null = null;
  private failures = 0;
  private stopped = true;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private pongTimer: ReturnType<typeof setTimeout> | undefined;
  private liveTimer: ReturnType<typeof setTimeout> | undefined;
  /** How many of the current stroke's points other people have been sent. */
  private pointsSent = 0;
  private readonly listeners = new Set<() => void>();

  constructor(backend: Backend, ids: Ids, fallback?: Backend) {
    this.backend = backend;
    this.ids = ids;
    this.fallback = fallback;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  start(saved?: Copy | null): void {
    this.stopped = false;
    this.activeAt = Date.now();
    if (saved) {
      this.keepPictures(saved);
      this.confirmed = new Map(saved.items.map((item) => [item.id, item]));
      this.savedIds = saved.items.map(({ id }) => id);
      this.rebuild();
    }
    this.open();
  }

  stop(): void {
    this.stopped = true;
    const { connection } = this;
    this.disconnected();
    connection?.close();
  }

  /** Call this when the person does something, so the connection isn't dropped for lack of use. */
  active(): void {
    this.activeAt = Date.now();
    if (this.status === 'resting') this.open();
  }

  // Copies

  async copy(): Promise<Copy> {
    const items = [...this.items.values()];
    const files = new Set(items.flatMap((item) => (item.kind === 'picture' ? [item.file] : [])));
    const pictures = await Promise.all([...files].map(async (file) => [file, await this.picture(file)] as const));
    return { items, pictures: new Map(pictures) };
  }

  /** Adds whatever is in this copy and not on the canvas. */
  bring(copy: Copy): void {
    this.keepPictures(copy);
    this.hand(copy.items.filter(({ id }) => !this.items.has(id)));
    this.unsaved = true;
    this.changed();
  }

  saved(): void {
    this.unsaved = false;
    this.changed();
  }

  picture(file: string): Promise<Blob> {
    let picture = this.pictures.get(file);
    if (!picture) {
      picture = this.backend.download(file);
      this.pictures.set(file, picture);
      picture.catch(() => { this.pictures.delete(file); });
    }
    return picture;
  }

  /** Gets them while the server has them, so that this page could hand them back. */
  private fetchPictures(items: Item[]): void {
    for (const item of items) if (item.kind === 'picture') this.picture(item.file).catch(() => undefined);
  }

  private keepPictures({ pictures }: Copy): void {
    for (const [file, blob] of pictures) this.pictures.set(file, Promise.resolve(blob));
  }

  /** Strokes go straight away, in batches. A picture can't go on the canvas until its file has. */
  private hand(items: Item[]): void {
    let batch: Item[] = [];
    let chars = 0;
    const send = () => {
      if (batch.length > 0) this.edit({ do: 'bring', items: batch });
      batch = [];
      chars = 0;
    };
    for (const item of items) {
      if (item.kind === 'picture') {
        this.owed.set(item.id, item);
        continue;
      }
      const size = JSON.stringify(item).length;
      if (batch.length === LIMITS.itemsAtOnce || chars + size > BRING_CHARS) send();
      batch.push(item);
      chars += size;
    }
    send();
    this.rebuild();
    void this.sendOwed();
  }

  private async sendOwed(): Promise<void> {
    const { connection } = this;
    if (this.status !== 'online') return;
    for (const { id } of [...this.owed.values()]) {
      const item = this.owed.get(id);
      if (item?.kind !== 'picture') continue;
      let problem = '';
      try {
        await this.backend.upload(this.ids, item.file, await this.picture(item.file));
      } catch (error) {
        problem = error instanceof Error ? error.message : 'A picture couldn’t be put back';
      }
      // It's tried again on the next connection.
      if (connection !== this.connection) return;
      // It may have been moved or deleted in the meantime.
      const now = this.owed.get(id);
      this.owed.delete(id);
      if (problem) {
        this.rebuild();
        this.showNotice(problem);
      } else if (now) {
        this.edit({ do: 'bring', items: [now] });
      }
    }
  }

  // Drawing

  beginStroke({ colour, erase, width }: PenStyle, x: number, y: number): void {
    this.pointsSent = 0;
    this.live.set(0, { kind: 'stroke', id: newId(), colour, erase, width, points: [round(x), round(y)] });
    this.sendLiveSoon();
    this.changed();
  }

  extendStroke(x: number, y: number): void {
    const stroke = this.live.get(0);
    if (stroke?.kind !== 'stroke') return;
    if (stroke.points.length >= LIMITS.pointsPerStroke * 2) {
      // Too long to send in one piece, so finish this one and carry on from its end.
      const [lastX = x, lastY = y] = stroke.points.slice(-2);
      this.finishLive();
      this.beginStroke(stroke, lastX, lastY);
      this.extendStroke(x, y);
      return;
    }
    stroke.points.push(round(x), round(y));
    this.sendLiveSoon();
    this.changed();
  }

  dragPicture(id: string, box: Box): void {
    this.live.set(0, { kind: 'place', id, box });
    this.sendLiveSoon();
    this.changed();
  }

  /** Turns the stroke or drag in progress into an edit. */
  finishLive(): void {
    const live = this.live.get(0);
    this.clearLive();
    if (live?.kind === 'stroke') {
      const { id, colour, erase, width, points } = live;
      this.change({ do: 'add', item: { kind: 'stroke', id, colour, erase, width, points } });
    } else if (live) {
      this.change({ do: 'place', id: live.id, box: live.box });
    }
  }

  cancelLive(): void {
    if (!this.live.has(0)) return;
    this.clearLive();
    this.connection?.send({ type: 'live', live: null });
    this.changed();
  }

  async addPicture(picture: Blob, box: Box): Promise<string> {
    const file = newId();
    await this.backend.upload(this.ids, file, picture);
    this.pictures.set(file, Promise.resolve(picture));
    const id = newId();
    this.change({ do: 'add', item: { kind: 'picture', id, file, ...box } });
    return id;
  }

  remove(id: string): void {
    this.change({ do: 'remove', id });
  }

  undo(): void { this.step(this.undoing, this.redoing); }
  redo(): void { this.step(this.redoing, this.undoing); }

  get canUndo(): boolean { return this.undoing.length > 0; }
  get canRedo(): boolean { return this.redoing.length > 0; }

  moveCursor(x: number, y: number): void {
    if (this.status === 'online') this.connection?.send({ type: 'cursor', x: round(x), y: round(y) });
  }

  // Chat

  say(text: string): void {
    this.edit({ do: 'say', text });
  }

  get chat(): (ChatLine & { waiting: boolean })[] {
    const waiting = this.pending.flatMap(({ action }) =>
      action.do === 'say' ? [{ name: this.you?.name ?? '', text: action.text, sentAt: 0, waiting: true }] : []);
    return [...this.chatLines.map((line) => ({ ...line, waiting: false })), ...waiting];
  }

  get unsent(): number { return this.pending.length; }

  showNotice(text: string): void {
    this.notice = text;
    this.changed();
  }

  private change(change: Change): void {
    const back = inverse(this.items, change);
    if (!back) return;
    this.undoing.push(back);
    if (this.undoing.length > UNDO_STEPS) this.undoing.shift();
    this.redoing = [];
    this.unsaved = true;
    this.edit(change);
  }

  private step(from: Change[], to: Change[]): void {
    for (let change = from.pop(); change; change = from.pop()) {
      const back = inverse(this.items, change);
      // Null if someone else has deleted the thing since. Try the step before it.
      if (!back) continue;
      to.push(back);
      this.unsaved = true;
      this.edit(change);
      return;
    }
    this.changed();
  }

  private edit(action: Action): void {
    this.active();
    this.pending.push({ n: this.nextEdit++, action, sent: false });
    if (action.do !== 'say') {
      if (action.do === 'remove' || action.do === 'place') apply(this.owed, action);
      apply(this.items, action);
      this.itemsVersion++;
    }
    this.sendPending();
    this.changed();
  }

  private sendPending(): void {
    if (this.status !== 'online') return;
    for (const edit of this.pending) {
      if (edit.sent) continue;
      edit.sent = true;
      this.connection?.send({ type: 'edit', n: edit.n, action: edit.action });
    }
  }

  private confirm(n: number): void {
    this.pending = this.pending.filter((edit) => edit.n > n);
  }

  private rebuild(): void {
    this.items = new Map([...this.confirmed, ...this.owed]);
    for (const { action } of this.pending) if (action.do !== 'say') apply(this.items, action);
    this.itemsVersion++;
  }

  /** Pointers report far more often than anyone can see, so points go out in batches. */
  private sendLiveSoon(): void {
    this.liveTimer ??= setTimeout(() => {
      this.liveTimer = undefined;
      const live = this.live.get(0);
      if (!live || this.status !== 'online') return;
      if (live.kind === 'stroke') {
        const points = live.points.slice(this.pointsSent);
        this.pointsSent = live.points.length;
        if (points.length > 0) this.connection?.send({ type: 'live', live: { ...live, points } });
      } else {
        this.connection?.send({ type: 'live', live });
      }
    }, SEND_LIVE_EVERY_MS);
  }

  private clearLive(): void {
    clearTimeout(this.liveTimer);
    this.liveTimer = undefined;
    this.live.delete(0);
  }

  // Connection

  private open(): void {
    this.status = 'connecting';
    this.changed();
    const connection: Connection = this.backend.connect(this.ids, {
      message: (message) => { if (connection === this.connection) this.receive(message); },
      pong: () => { if (connection === this.connection) clearTimeout(this.pongTimer); },
      close: (reason) => { if (connection === this.connection) this.lost(reason); },
    });
    this.connection = connection;
  }

  private disconnected(): void {
    this.connection = null;
    this.status = 'offline';
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    clearTimeout(this.pongTimer);
    this.cursors.clear();
    for (const person of this.live.keys()) if (person !== 0) this.live.delete(person);
    this.changed();
  }

  private lost(reason: string): void {
    this.disconnected();
    if (this.stopped) return;
    if (reason) this.showNotice(reason);

    this.failures++;
    if (this.fallback && !this.you && !reason && this.failures >= TRIES_BEFORE_FALLBACK) {
      this.backend = this.fallback;
      this.usingFallback = true;
      this.open();
      return;
    }
    // Wait longer each time, by a random amount, so that everyone on a canvas
    // doesn't come back at the same instant.
    const longest = Math.min(15_000, 300 * 2 ** this.failures);
    this.after(longest * (0.5 + Math.random() / 2), () => { this.open(); });
  }

  /** A dead connection can look open for minutes, so ask for a sign of life. */
  private keepAlive(): void {
    if (Date.now() - this.activeAt > REST_AFTER_MS) {
      const { connection } = this;
      this.disconnected();
      this.status = 'resting';
      this.changed();
      connection?.close();
      return;
    }
    this.connection?.ping();
    clearTimeout(this.pongTimer);
    this.pongTimer = setTimeout(() => {
      const { connection } = this;
      this.lost('');
      connection?.close();
    }, PONG_WITHIN_MS);
    this.after(PING_EVERY_MS, () => { this.keepAlive(); });
  }

  private after(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private receive(message: ServerMessage): void {
    // Watching someone else draw counts as using it.
    if (message.type === 'change' || message.type === 'live' || message.type === 'chat') this.activeAt = Date.now();
    switch (message.type) {
      case 'welcome':
        this.you = message.you;
        this.people = message.people;
        this.fresh = message.fresh;
        // A server that has lost the canvas has lost the chat too.
        if (!this.fresh || message.chat.length > 0) this.chatLines = message.chat;
        this.confirm(message.lastEdit);
        this.incoming = [];
        break;
      case 'items':
        this.incoming.push(...message.items);
        if (!message.done) return;
        this.arrived(this.incoming);
        break;
      case 'change': {
        const { from, n, change } = message;
        apply(this.confirmed, change);
        if (change.do === 'add') this.fetchPictures([change.item]);
        else if (change.do === 'bring') this.fetchPictures(change.items);
        if (from === this.you?.number) this.confirm(n);
        else if (change.do !== 'bring' && this.live.get(from)?.id === (change.do === 'add' ? change.item.id : change.id)) {
          this.live.delete(from);
        }
        this.rebuild();
        break;
      }
      case 'chat':
        this.chatLines = [...this.chatLines, message.line].slice(-LIMITS.chatKept);
        if (message.from === this.you?.number) this.confirm(message.n);
        break;
      case 'refused':
        this.confirm(message.n);
        this.rebuild();
        this.notice = message.reason;
        break;
      case 'people': {
        this.people = message.people;
        const here = new Set(message.people.map(({ number }) => number));
        for (const number of this.cursors.keys()) if (!here.has(number)) this.cursors.delete(number);
        for (const number of this.live.keys()) if (number !== 0 && !here.has(number)) this.live.delete(number);
        break;
      }
      case 'live':
        this.receiveLive(message.from, message.live);
        break;
      case 'cursor':
        this.cursors.set(message.from, { x: message.x, y: message.y });
    }
    this.changed();
  }

  /** The whole canvas has come in, as the server has it. */
  private arrived(items: Item[]): void {
    const mine = [...this.items.values()];
    this.confirmed = new Map(items.map((item) => [item.id, item]));
    this.fetchPictures(items);
    this.incoming = [];
    this.status = 'online';
    this.failures = 0;
    this.notice = '';
    for (const edit of this.pending) edit.sent = false;

    if (this.fresh && mine.length > 0) {
      // Our copy already has our unsent changes in it.
      this.pending = this.pending.filter(({ action }) => action.do === 'say');
      this.owed.clear();
      this.hand(mine);
    } else {
      this.rebuild();
      void this.sendOwed();
      if (this.savedIds.some((id) => !this.items.has(id))) {
        this.notice = 'This canvas was already open, so you’re seeing it as it is now. Yours is under My saves.';
      }
    }
    this.savedIds = [];
    this.sendPending();
    this.pointsSent = 0;
    this.keepAlive();
  }

  private receiveLive(from: number, live: Live | null): void {
    if (!live) {
      this.live.delete(from);
      return;
    }
    const current = this.live.get(from);
    if (live.kind === 'stroke') {
      if (current?.kind === 'stroke' && current.id === live.id) {
        // The server checks each message but doesn't add them up, so a page that lies could go on forever.
        if (current.points.length + live.points.length > LIMITS.pointsPerStroke * 2) return;
        current.points.push(...live.points);
      } else {
        this.live.set(from, live);
      }
      const [x = 0, y = 0] = live.points.slice(-2);
      this.cursors.set(from, { x, y });
    } else {
      this.live.set(from, live);
    }
  }

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}

const newId = () => crypto.randomUUID();
const round = (value: number) =>
  Math.round(Math.max(-LIMITS.coordinate, Math.min(LIMITS.coordinate, value)) * 10) / 10;
