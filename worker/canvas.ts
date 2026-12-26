import { DurableObject } from 'cloudflare:workers';
import { pictureType } from '../shared/canvas/files';
import type { Item } from '../shared/canvas/model';
import { LIMITS, PING, PONG, type ChatLine } from '../shared/canvas/protocol';
import { Room, type Member, type Store } from '../shared/canvas/room';

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const REMEMBERED_CLIENTS = 200;

type Upload = { file: string } | { error: string; status: number };

/** Runs one canvas. Cloudflare keeps a single copy per canvas, so its edits have one order. */
export class CanvasRoom extends DurableObject {
  private readonly sql: SqlStorage;
  private readonly room: Room<WebSocket>;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.createTables();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));

    this.room = new Room<WebSocket>({
      now: () => Date.now(),
      members: () => ctx.getWebSockets().flatMap((socket): [WebSocket, Member][] => {
        const attached = attachedTo(socket);
        return attached && socket.readyState === WebSocket.OPEN ? [[socket, attached.member]] : [];
      }),
      heardAt: (socket) =>
        ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? attachedTo(socket)?.joinedAt ?? 0,
      // Kept with the socket, because an idle room is dropped from memory while its sockets stay open.
      attach: (socket, member) => { socket.serializeAttachment({ member, joinedAt: Date.now() }); },
      // Cloudflare holds messages back until the writes before them are on disk, so
      // nobody is told about an edit that could still be lost.
      send: (socket, message) => { socket.send(JSON.stringify(message)); },
      disconnect: (socket, reason) => { socket.close(1008, reason); },
    }, this.store());
  }

  override async fetch(request: Request): Promise<Response> {
    const { searchParams } = new URL(request.url);
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    this.room.join(ours, searchParams.get('client') ?? '', searchParams.get('browser') ?? '');
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    const attached = attachedTo(socket);
    if (attached && typeof data === 'string') this.room.receive(socket, attached.member, data);
  }

  override webSocketClose(socket: WebSocket): void {
    this.room.leave(socket);
    socket.close();
    if (!this.others(socket)) this.deleteUnusedFiles();
  }

  /** Nobody has opened the canvas for a month. */
  override async alarm(): Promise<void> {
    if (this.others()) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    else await this.ctx.storage.deleteAll();
  }

  /** Only someone who's on the canvas can add files to it. */
  saveFile(clientId: string, bytes: ArrayBuffer): Upload {
    const present = this.ctx.getWebSockets().some((socket) => attachedTo(socket)?.member.clientId === clientId);
    if (!present) return { error: 'Join the canvas first', status: 403 };
    const type = pictureType(new Uint8Array(bytes));
    if (!type) return { error: 'Only PNG, JPEG and WebP pictures work', status: 415 };
    const { count } = this.sql.exec<{ count: number }>('SELECT COUNT(*) AS count FROM files').one();
    if (count >= LIMITS.pictures) return { error: 'This canvas has as many pictures as it can hold', status: 409 };

    const file = crypto.randomUUID();
    this.sql.exec('INSERT INTO files (id, type, bytes) VALUES (?, ?, ?)', file, type, bytes);
    return { file };
  }

  readFile(file: string): { type: string; bytes: ArrayBuffer } | null {
    return this.sql.exec<{ type: string; bytes: ArrayBuffer }>('SELECT type, bytes FROM files WHERE id = ?', file)
      .toArray()[0] ?? null;
  }

  private others(leaving?: WebSocket): boolean {
    return this.ctx.getWebSockets().some((socket) => socket !== leaving && socket.readyState === WebSocket.OPEN);
  }

  /** Waits until everyone has gone, so that undoing a delete still works while they're here. */
  private deleteUnusedFiles(): void {
    for (const { id } of this.sql.exec<{ id: string }>('SELECT id FROM files').toArray()) {
      if (!this.room.isUsed(id)) this.sql.exec('DELETE FROM files WHERE id = ?', id);
    }
  }

  private createTables(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS items (position INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, item TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chat (position INTEGER PRIMARY KEY, line TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, last_edit INTEGER NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, type TEXT NOT NULL, bytes BLOB NOT NULL);
    `);
  }

  private store(): Store {
    const { sql } = this;
    return {
      items: () => sql.exec<{ item: string }>('SELECT item FROM items ORDER BY position')
        .toArray().map(({ item }) => JSON.parse(item) as Item),
      chat: () => sql.exec<{ line: string }>('SELECT line FROM chat ORDER BY position')
        .toArray().map(({ line }) => JSON.parse(line) as ChatLine),
      hasFile: (file) => sql.exec('SELECT 1 FROM files WHERE id = ?', file).toArray().length > 0,
      lastEdit: (clientId) =>
        sql.exec<{ last_edit: number }>('SELECT last_edit FROM clients WHERE id = ?', clientId).toArray()[0]?.last_edit ?? 0,
      setLastEdit: (clientId, n) => {
        sql.exec(
          'INSERT INTO clients VALUES (?1, ?2, ?3) ON CONFLICT (id) DO UPDATE SET last_edit = ?2, seen = ?3',
          clientId, n, Date.now(),
        );
        if (n === 1) {
          sql.exec(
            'DELETE FROM clients WHERE id NOT IN (SELECT id FROM clients ORDER BY seen DESC LIMIT ?)',
            REMEMBERED_CLIENTS,
          );
        }
      },
      putItem: (item) => {
        sql.exec(
          'INSERT INTO items (id, item) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET item = ?2',
          item.id, JSON.stringify(item),
        );
      },
      removeItem: (id) => { sql.exec('DELETE FROM items WHERE id = ?', id); },
      addChat: (line) => {
        sql.exec('INSERT INTO chat (line) VALUES (?)', JSON.stringify(line));
        sql.exec('DELETE FROM chat WHERE position <= (SELECT MAX(position) FROM chat) - ?', LIMITS.chatKept);
      },
    };
  }
}

const attachedTo = (socket: WebSocket) =>
  socket.deserializeAttachment() as { member: Member; joinedAt: number } | null;

const PATH = /^\/api\/canvas\/([a-z0-9]{8,24})(?:\/files(?:\/([a-z0-9-]{36}))?)?$/;
const PRIVATE_ID = /^[a-z0-9-]{36}$/;

const failure = (status: number, error: string) => Response.json({ error }, { status });

/** Checks a request before it wakes a canvas up. */
export async function handleCanvas(request: Request, rooms: DurableObjectNamespace<CanvasRoom>): Promise<Response> {
  const url = new URL(request.url);
  const [, name, file] = PATH.exec(url.pathname) ?? [];
  if (!name) return failure(404, 'No such canvas');
  const room = rooms.getByName(name);

  if (file) {
    if (request.method !== 'GET') return failure(405, 'Only GET is supported');
    const found = await room.readFile(file);
    if (!found) return failure(404, 'No such picture');
    return new Response(found.bytes, {
      headers: {
        'Content-Type': found.type,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, max-age=31536000, immutable',
      },
    });
  }

  // Browsers let any site send requests to any other, so pages elsewhere are turned away here.
  if (request.headers.get('Origin') !== url.origin) return failure(403, 'Not allowed from this site');
  const client = url.searchParams.get('client') ?? '';
  if (!PRIVATE_ID.test(client)) return failure(400, 'Missing client id');

  if (url.pathname.endsWith('/files')) {
    if (request.method !== 'POST') return failure(405, 'Only POST is supported');
    if (Number(request.headers.get('Content-Length') ?? Infinity) > LIMITS.pictureBytes) {
      return failure(413, 'That picture is too big');
    }
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > LIMITS.pictureBytes) return failure(413, 'That picture is too big');
    const saved = await room.saveFile(client, bytes);
    return 'error' in saved ? failure(saved.status, saved.error) : Response.json(saved, { status: 201 });
  }

  if (request.headers.get('Upgrade') !== 'websocket') return failure(426, 'Connect with a WebSocket');
  if (!PRIVATE_ID.test(url.searchParams.get('browser') ?? '')) return failure(400, 'Missing browser id');
  return room.fetch(request);
}
