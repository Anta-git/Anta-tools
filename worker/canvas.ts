import { DurableObject } from 'cloudflare:workers';
import { pictureType } from '../shared/canvas/files';
import { LIMITS, PING, PONG } from '../shared/canvas/protocol';
import { Room } from '../shared/canvas/room';
import { addressKey } from './address';

const SWEEP_MS = 60_000;

export interface CanvasEnv {
  CANVAS: DurableObjectNamespace<CanvasRoom>;
  /** How often one address can open a canvas. Set in wrangler.jsonc. */
  OPENS: RateLimit;
}

/**
 * Runs one canvas. Cloudflare keeps a single copy per canvas, so its edits have one order.
 *
 * It stores nothing: a canvas is gone soon after the last person leaves.
 * That rules out Cloudflare's hibernating WebSockets, which would drop the canvas
 * from memory while people still had it open.
 */
export class CanvasRoom extends DurableObject<CanvasEnv> {
  private readonly room = new Room<WebSocket>({
    now: () => Date.now(),
    send: (socket, message) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); },
    disconnect: (socket, reason) => { socket.close(1008, reason); },
  });
  private sweeping: ReturnType<typeof setInterval> | undefined;

  override fetch(request: Request): Response {
    const { searchParams } = new URL(request.url);
    const { 0: theirs, 1: ours } = new WebSocketPair();
    ours.accept();
    ours.addEventListener('message', ({ data }) => {
      if (data !== PING) {
        if (typeof data === 'string') this.room.receive(ours, data);
      } else if (this.room.heardFrom(ours)) {
        ours.send(PONG);
      }
    });
    ours.addEventListener('close', () => {
      ours.close();
      this.left(ours);
    });
    ours.addEventListener('error', () => { this.left(ours); });

    this.room.join(ours, searchParams.get('client') ?? '', searchParams.get('browser') ?? '');
    // A connection can die without saying so, and would keep the canvas running for nobody.
    this.sweeping ??= setInterval(() => {
      this.room.dropSilent();
      this.stopIfEmpty();
    }, SWEEP_MS);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** Canvases used to be stored, each with an alarm for 30 days after its last visit. This clears those out. */
  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }

  addFile(clientId: string, id: string, type: string, bytes: ArrayBuffer): string | null {
    return this.room.addFile(clientId, id, new Blob([bytes], { type }));
  }

  async readFile(id: string): Promise<{ type: string; bytes: ArrayBuffer } | null> {
    const file = this.room.files.get(id);
    return file ? { type: file.type, bytes: await file.arrayBuffer() } : null;
  }

  private left(socket: WebSocket): void {
    this.room.leave(socket);
    this.stopIfEmpty();
  }

  private stopIfEmpty(): void {
    if (!this.room.isEmpty) return;
    clearInterval(this.sweeping);
    this.sweeping = undefined;
  }
}

const PATH = /^\/api\/canvas\/([a-z0-9]{8,24})(?:\/files\/([a-z0-9-]{36}))?$/;
const PRIVATE_ID = /^[a-z0-9-]{36}$/;

const failure = (status: number, error: string) => Response.json({ error }, { status });

/** Browsers don't show a page why a WebSocket was refused, so this opens one to say so and closes it. */
function turnAway(reason: string): Response {
  const { 0: theirs, 1: ours } = new WebSocketPair();
  ours.accept();
  ours.close(1008, reason);
  return new Response(null, { status: 101, webSocket: theirs });
}

/** Checks a request before it reaches a canvas. */
export async function handleCanvas(request: Request, env: CanvasEnv): Promise<Response> {
  const url = new URL(request.url);
  const [, name, file] = PATH.exec(url.pathname) ?? [];
  if (!name) return failure(404, 'No such canvas');
  const room = env.CANVAS.getByName(name);

  if (file && request.method === 'GET') {
    const found = await room.readFile(file);
    if (!found) return failure(404, 'No such picture');
    return new Response(found.bytes, {
      headers: {
        'Content-Type': found.type,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'no-store',
      },
    });
  }

  // Browsers let any site send requests to any other, so pages elsewhere are turned away here.
  if (request.headers.get('Origin') !== url.origin) return failure(403, 'Not allowed from this site');
  const client = url.searchParams.get('client') ?? '';
  if (!PRIVATE_ID.test(client)) return failure(400, 'Missing client id');

  if (file) {
    if (request.method !== 'PUT') return failure(405, 'Only GET and PUT are supported');
    if (Number(request.headers.get('Content-Length') ?? Infinity) > LIMITS.pictureBytes) {
      return failure(413, 'That picture is too big');
    }
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > LIMITS.pictureBytes) return failure(413, 'That picture is too big');
    const type = pictureType(new Uint8Array(bytes));
    if (!type) return failure(415, 'Only PNG, JPEG and WebP pictures work');
    const problem = await room.addFile(client, file, type, bytes);
    return problem ? failure(409, problem) : new Response(null, { status: 204 });
  }

  if (request.headers.get('Upgrade') !== 'websocket') return failure(426, 'Connect with a WebSocket');
  if (!PRIVATE_ID.test(url.searchParams.get('browser') ?? '')) return failure(400, 'Missing browser id');
  const { success } = await env.OPENS.limit({ key: addressKey(request) });
  if (!success) return turnAway('That’s a lot of canvases. Wait a minute and it’ll open.');
  return room.fetch(request);
}
