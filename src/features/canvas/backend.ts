import type { Item } from '../../../shared/canvas/model';
import { PING, PONG, type ChatLine, type ClientMessage, type ServerMessage } from '../../../shared/canvas/protocol';
import { Room, type Member } from '../../../shared/canvas/room';

export interface Ids {
  /** New every time the page loads. Lets the server recognise edits it's sent twice. */
  client: string;
  /** Kept by the browser, so you have the same name next time. */
  browser: string;
}

export interface Handlers {
  message: (message: ServerMessage) => void;
  pong: () => void;
  close: (reason: string) => void;
}

export interface Connection {
  send: (message: ClientMessage) => void;
  ping: () => void;
  close: () => void;
}

/** Everything the page needs from a server. */
export interface Backend {
  connect: (ids: Ids, handlers: Handlers) => Connection;
  /** Returns the id of the stored file. */
  upload: (ids: Ids, picture: Blob) => Promise<string>;
  fileUrl: (file: string) => string;
}

export function serverBackend(name: string): Backend {
  const base = `/api/canvas/${name}`;
  return {
    connect: ({ client, browser }, handlers) => {
      const url = new URL(`${base}?client=${client}&browser=${browser}`, window.location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url);
      const send = (text: string) => { if (socket.readyState === WebSocket.OPEN) socket.send(text); };
      socket.onmessage = ({ data }) => {
        if (data === PONG) handlers.pong();
        else handlers.message(JSON.parse(data as string) as ServerMessage);
      };
      socket.onclose = ({ reason }) => { handlers.close(reason); };
      return {
        send: (message) => { send(JSON.stringify(message)); },
        ping: () => { send(PING); },
        close: () => { socket.close(); },
      };
    },
    upload: async ({ client }, picture) => {
      const response = await fetch(`${base}/files?client=${client}`, { method: 'POST', body: picture });
      const body = await response.json() as { file?: string; error?: string };
      if (!body.file) throw new Error(body.error ?? 'The upload didn’t work');
      return body.file;
    },
    fileUrl: (file) => `${base}/files/${file}`,
  };
}

/** A canvas inside this tab, run by the same code the server uses. */
export function localBackend(): Backend {
  const members = new Map<Handlers, { member: Member; heardAt: number }>();
  const items = new Map<string, Item>();
  const chat: ChatLine[] = [];
  const lastEdits = new Map<string, number>();
  const files = new Map<string, string>();

  const room = new Room<Handlers>({
    now: () => Date.now(),
    members: () => [...members].map(([handlers, { member }]) => [handlers, member]),
    heardAt: (handlers) => members.get(handlers)?.heardAt ?? 0,
    attach: (handlers, member) => { members.set(handlers, { member, heardAt: Date.now() }); },
    send: (handlers, message) => { handlers.message(message); },
    disconnect: (handlers, reason) => {
      members.delete(handlers);
      handlers.close(reason);
    },
  }, {
    items: () => [...items.values()],
    chat: () => [...chat],
    hasFile: (file) => files.has(file),
    lastEdit: (client) => lastEdits.get(client) ?? 0,
    setLastEdit: (client, n) => { lastEdits.set(client, n); },
    putItem: (item) => { items.set(item.id, item); },
    removeItem: (id) => { items.delete(id); },
    addChat: (line) => { chat.push(line); },
  });

  return {
    connect: ({ client, browser }, handlers) => {
      // A real socket never answers before the caller has finished opening it.
      queueMicrotask(() => { room.join(handlers, client, browser); });
      return {
        send: (message) => {
          const entry = members.get(handlers);
          if (entry) room.receive(handlers, entry.member, JSON.stringify(message));
        },
        ping: () => {
          const entry = members.get(handlers);
          if (!entry) return;
          entry.heardAt = Date.now();
          handlers.pong();
        },
        close: () => {
          if (!members.delete(handlers)) return;
          room.leave(handlers);
          handlers.close('');
        },
      };
    },
    upload: async (_, picture) => {
      const file = crypto.randomUUID();
      files.set(file, await asDataUrl(picture));
      return file;
    },
    fileUrl: (file) => files.get(file) ?? '',
  };
}

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => { resolve(reader.result as string); };
    reader.onerror = () => { reject(new Error('Couldn’t read that picture')); };
    reader.readAsDataURL(blob);
  });
}
