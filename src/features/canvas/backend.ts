import { PING, PONG, type ClientMessage, type ServerMessage } from '../../../shared/canvas/protocol';
import { Room } from '../../../shared/canvas/room';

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
  /** Gives everyone on the canvas a picture, under an id chosen here. Sending it twice does no harm. */
  upload: (ids: Ids, file: string, picture: Blob) => Promise<void>;
  download: (file: string) => Promise<Blob>;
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
    upload: async ({ client }, file, picture) => {
      const response = await fetch(`${base}/files/${file}?client=${client}`, { method: 'PUT', body: picture });
      if (response.ok) return;
      const { error } = await response.json() as { error?: string };
      throw new Error(error ?? 'The upload didn’t work');
    },
    download: async (file) => {
      const response = await fetch(`${base}/files/${file}`);
      if (!response.ok) throw new Error('That picture is gone');
      return response.blob();
    },
  };
}

/** A canvas inside this tab, run by the same code the server uses. */
export function localBackend(): Backend {
  const room = new Room<Handlers>({
    now: () => Date.now(),
    send: (handlers, message) => { handlers.message(message); },
    disconnect: (handlers, reason) => { handlers.close(reason); },
  });

  return {
    connect: ({ client, browser }, handlers) => {
      // A real socket never answers before the caller has finished opening it.
      queueMicrotask(() => { room.join(handlers, client, browser); });
      return {
        send: (message) => { room.receive(handlers, JSON.stringify(message)); },
        ping: () => { if (room.heardFrom(handlers)) handlers.pong(); },
        close: () => { if (room.leave(handlers)) handlers.close(''); },
      };
    },
    upload: ({ client }, file, picture) => {
      const problem = room.addFile(client, file, picture);
      return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
    },
    download: (file) => {
      const found = room.files.get(file);
      return found ? Promise.resolve(found) : Promise.reject(new Error('That picture is gone'));
    },
  };
}
