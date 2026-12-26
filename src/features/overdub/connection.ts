import type { ClientMessage, ServerMessage } from '../../../shared/overdub/protocol';
import { Room, type Member } from '../../../shared/overdub/room';

export interface Handlers {
  message: (message: ServerMessage) => void;
  close: () => void;
}

export interface Connection {
  send: (message: ClientMessage) => void;
  close: () => void;
}

export type Connect = (clientId: string, handlers: Handlers) => Connection;

export function connectToServer(roomName: string): Connect {
  return (clientId, handlers) => {
    const url = new URL(`/api/overdub/${roomName}?client=${clientId}`, window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    socket.onmessage = ({ data }) => { handlers.message(JSON.parse(data as string) as ServerMessage); };
    socket.onclose = () => { handlers.close(); };
    return {
      send: (message) => { if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message)); },
      close: () => { socket.close(); },
    };
  };
}

/** A room inside this tab, running the same code the server does. */
export function createLocalRoom(): Connect {
  const members = new Map<Handlers, Member>();
  const room = new Room<Handlers>({
    now: () => Date.now(),
    members: () => [...members],
    attach: (handlers, member) => { members.set(handlers, member); },
    send: (handlers, message) => { handlers.message(message); },
    disconnect: (handlers) => {
      members.delete(handlers);
      handlers.close();
    },
    save: () => undefined,
  });

  return (clientId, handlers) => {
    // A real socket never answers before the caller has finished opening it.
    queueMicrotask(() => { room.join(handlers, clientId); });
    return {
      send: (message) => {
        const member = members.get(handlers);
        if (member) room.receive(handlers, member, JSON.stringify(message));
      },
      close: () => {
        if (!members.delete(handlers)) return;
        room.leave(handlers);
        handlers.close();
      },
    };
  };
}

/** Holds every message back, in both directions, to imitate a slow connection. */
export function withDelay(connect: Connect): { connect: Connect; setDelay: (ms: number) => void } {
  let delayMs = 0;
  const delayed: Connect = (clientId, handlers) => {
    const later = () => {
      let lastDue = 0;
      return (run: () => void) => {
        const now = performance.now();
        // Never earlier than the message before it, even if the delay was just lowered.
        lastDue = Math.max(lastDue, now + delayMs);
        setTimeout(run, lastDue - now);
      };
    };
    const incoming = later();
    const outgoing = later();
    let closed = false;
    const connection = connect(clientId, {
      message: (message) => { incoming(() => { if (!closed) handlers.message(message); }); },
      close: () => {
        closed = true;
        handlers.close();
      },
    });
    return {
      send: (message) => { outgoing(() => { if (!closed) connection.send(message); }); },
      close: () => { connection.close(); },
    };
  };

  return { connect: delayed, setDelay: (ms) => { delayMs = ms; } };
}
