import { DurableObject } from 'cloudflare:workers';
import { Room, type Member, type SavedRoom } from '../shared/overdub/room';

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** Hosts one room. Cloudflare runs a single copy per room name, so its edits have one order. */
export class OverdubRoom extends DurableObject {
  private readonly room: Room<WebSocket>;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.room = new Room<WebSocket>(
      {
        now: () => Date.now(),
        members: () => ctx.getWebSockets().flatMap((socket): [WebSocket, Member][] => {
          const member = memberOf(socket);
          return member && socket.readyState === WebSocket.OPEN ? [[socket, member]] : [];
        }),
        // Kept with the socket, because an idle room is dropped from memory while its sockets stay open.
        attach: (socket, member) => { socket.serializeAttachment(member); },
        send: (socket, message) => { socket.send(JSON.stringify(message)); },
        disconnect: (socket, reason) => { socket.close(1008, reason); },
        // Cloudflare holds outgoing messages until this write is on disk, so nobody
        // is told about an edit that could still be lost.
        save: (room) => { ctx.storage.kv.put('room', room); },
      },
      ctx.storage.kv.get<SavedRoom>('room'),
    );
  }

  override async fetch(request: Request): Promise<Response> {
    const clientId = new URL(request.url).searchParams.get('client') ?? '';
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    this.room.join(ours, clientId);
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  override webSocketMessage(socket: WebSocket, data: string | ArrayBuffer): void {
    const member = memberOf(socket);
    if (member && typeof data === 'string') this.room.receive(socket, member, data);
  }

  override webSocketClose(socket: WebSocket): void {
    this.room.leave(socket);
    socket.close();
  }

  /** Nobody has opened the room for a month. */
  override async alarm(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    else await this.ctx.storage.deleteAll();
  }
}

const memberOf = (socket: WebSocket) => socket.deserializeAttachment() as Member | null;

const ROOM_PATH = /^\/api\/overdub\/([a-z0-9]{8,24})$/;
const CLIENT_ID = /^[a-z0-9-]{16,40}$/;

/** Checks a request to join a room before waking the room up. */
export function joinRoom(request: Request, rooms: DurableObjectNamespace<OverdubRoom>): Response | Promise<Response> {
  const url = new URL(request.url);
  const name = ROOM_PATH.exec(url.pathname)?.[1];
  if (!name) return Response.json({ error: 'No such room' }, { status: 404 });
  if (request.headers.get('Upgrade') !== 'websocket') {
    return Response.json({ error: 'Connect with a WebSocket' }, { status: 426, headers: { Upgrade: 'websocket' } });
  }
  // Browsers let any site open a socket to any other, so pages elsewhere are turned away here.
  if (request.headers.get('Origin') !== url.origin) {
    return Response.json({ error: 'Not allowed from this site' }, { status: 403 });
  }
  if (!CLIENT_ID.test(url.searchParams.get('client') ?? '')) {
    return Response.json({ error: 'Missing client id' }, { status: 400 });
  }
  return rooms.getByName(name).fetch(request);
}
