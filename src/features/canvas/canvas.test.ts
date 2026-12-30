import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pictureType } from '../../../shared/canvas/files';
import type { Stroke } from '../../../shared/canvas/model';
import { nameFor } from '../../../shared/canvas/names';
import { LIMITS, parseClientMessage } from '../../../shared/canvas/protocol';
import { localBackend, type Backend, type Handlers } from './backend';
import { CanvasClient } from './client';
import { cameraFor, resize, toCanvas, toScreen, zoomAt } from './geometry';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = (ms = 200) => vi.advanceTimersByTimeAsync(ms);
const ids = () => ({ client: crypto.randomUUID(), browser: crypto.randomUUID() });
const pen = { colour: '#112233', erase: false, width: 4 };
const quiet: Handlers = { message: () => undefined, pong: () => undefined, close: () => undefined };

/** Holds every message back, in both directions, to imitate a slow connection. */
function slowed(backend: Backend) {
  let delay = 0;
  const queue = () => {
    let lastDue = 0;
    return (run: () => void) => {
      lastDue = Math.max(lastDue, Date.now() + delay);
      setTimeout(run, lastDue - Date.now());
    };
  };
  const slow: Backend = {
    ...backend,
    connect: (who, handlers) => {
      const [incoming, outgoing] = [queue(), queue()];
      let closed = false;
      const connection = backend.connect(who, {
        ...handlers,
        message: (message) => { incoming(() => { if (!closed) handlers.message(message); }); },
        close: (reason) => {
          closed = true;
          handlers.close(reason);
        },
      });
      return { ...connection, send: (message) => { outgoing(() => { if (!closed) connection.send(message); }); } };
    },
  };
  return { slow, setDelay: (ms: number) => { delay = ms; } };
}

async function twoPeople() {
  const backend = localBackend();
  const { slow, setDelay } = slowed(backend);
  const alice = new CanvasClient(backend, ids());
  const bob = new CanvasClient(slow, ids());
  alice.start();
  bob.start();
  await settle();
  return { alice, bob, setDelay, backend };
}

function draw(client: CanvasClient, ...points: [number, number][]) {
  const [[x, y] = [0, 0], ...rest] = points;
  client.beginStroke(pen, x, y);
  for (const point of rest) client.extendStroke(...point);
  client.finishLive();
}

const drawn = (client: CanvasClient) => [...client.items.values()];

describe('drawing together', () => {
  it('shows a stroke to others while it is being drawn, then once when it is done', async () => {
    const { alice, bob } = await twoPeople();
    alice.beginStroke(pen, 0, 0);
    alice.extendStroke(5, 5);
    await settle();
    alice.extendStroke(9, 9);
    await settle();
    expect([...bob.live.values()]).toMatchObject([{ points: [0, 0, 5, 5, 9, 9] }]);
    expect(bob.items.size).toBe(0);

    alice.finishLive();
    await settle();
    expect(bob.live.size).toBe(0);
    expect(drawn(bob)).toEqual(drawn(alice));
  });

  it('never makes you wait to see your own drawing', async () => {
    const { bob, setDelay } = await twoPeople();
    setDelay(5000);
    draw(bob, [0, 0], [10, 10]);
    expect(bob.items.size).toBe(1);
  });

  it('ends with the same drawing order for everyone', async () => {
    const { alice, bob, setDelay } = await twoPeople();
    setDelay(300);
    draw(bob, [1, 1]);
    draw(alice, [2, 2]);
    await settle(2000);
    expect(drawn(bob)).toEqual(drawn(alice));
    expect(drawn(bob).map((item) => (item as Stroke).points[0])).toEqual([2, 1]);
  });

  it('keeps what you do while disconnected, and sends it once', async () => {
    const { alice, bob } = await twoPeople();
    bob.stop();
    draw(bob, [3, 3], [4, 4]);
    bob.say('still here');
    await settle();
    expect(alice.items.size).toBe(0);
    bob.start();
    await settle();
    expect(alice.items.size).toBe(1);
    expect(alice.chat.map(({ text }) => text)).toEqual(['still here']);
    expect(bob.unsent).toBe(0);
  });

  it('does not repeat an edit whose confirmation was lost', async () => {
    const { alice, bob, setDelay } = await twoPeople();
    setDelay(200);
    bob.say('hello');
    await settle(300); // The room has it, but Bob hasn't heard so yet.
    expect(alice.chat).toHaveLength(1);
    expect(bob.unsent).toBe(1);
    bob.stop();
    bob.start();
    await settle(2000);
    expect(alice.chat).toHaveLength(1);
    expect(bob.chat).toHaveLength(1);
  });

  it('splits a stroke that is too long to send', async () => {
    const { alice, bob } = await twoPeople();
    const points = Array.from({ length: LIMITS.pointsPerStroke + 500 }, (_, i): [number, number] => [i, i % 7]);
    draw(alice, ...points);
    await settle();
    expect(drawn(bob)).toHaveLength(2);
    expect(drawn(bob)).toEqual(drawn(alice));
  });

  it('agrees after a lot of random edits over a bad connection', async () => {
    let seed = 11;
    const random = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    const { alice, bob, setDelay } = await twoPeople();
    for (let i = 0; i < 400; i++) {
      setDelay(random(300));
      const who = random(2) ? alice : bob;
      const some = drawn(who).at(random(Math.max(1, who.items.size)));
      const what = random(6);
      if (what === 0 && some) who.remove(some.id);
      else if (what === 1) who.undo();
      else if (what === 2) who.redo();
      else draw(who, [random(100), random(100)], [random(100), random(100)]);
      if (random(20) === 0) bob.stop();
      if (random(5) === 0 && bob.status === 'offline') bob.start();
      await settle(random(120));
    }
    if (bob.status === 'offline') bob.start();
    await settle(5000);
    expect(bob.unsent).toBe(0);
    expect(alice.items.size).toBeGreaterThan(20);
    expect(drawn(bob)).toEqual(drawn(alice));
  });
});

describe('undo', () => {
  it('only undoes your own work', async () => {
    const { alice, bob } = await twoPeople();
    draw(alice, [1, 1]);
    await settle();
    draw(bob, [2, 2]);
    await settle();
    alice.undo();
    await settle();
    expect(drawn(bob).map((item) => (item as Stroke).points[0])).toEqual([2]);
    alice.redo();
    await settle();
    expect(bob.items.size).toBe(2);
  });

  it('skips things that someone else has deleted', async () => {
    const { alice, bob } = await twoPeople();
    draw(alice, [1, 1]);
    draw(alice, [2, 2]);
    await settle();
    const newest = drawn(bob).at(-1);
    bob.remove(newest?.id ?? '');
    await settle();
    alice.undo();
    expect(alice.items.size).toBe(0);
  });
});

describe('pictures', () => {
  const addTo = async (client: CanvasClient, backend: Backend) => {
    vi.spyOn(backend, 'upload').mockResolvedValue(); // Says it worked, but the room never got it.
    return client.addPicture(new Blob(['x']), { x: 0, y: 0, width: 40, height: 20 });
  };

  it('takes back a picture the room refuses', async () => {
    const { alice, backend } = await twoPeople();
    await addTo(alice, backend);
    await settle();
    expect(alice.items.size).toBe(0);
    expect(alice.notice).toContain('picture');
  });

  it('keeps its shape and the opposite corner when resized', () => {
    const box = { x: 10, y: 10, width: 100, height: 50 };
    expect(resize(box, 'se', { x: 210, y: 20 })).toEqual({ x: 10, y: 10, width: 200, height: 100 });
    expect(resize(box, 'nw', { x: 60, y: 60 })).toEqual({ x: 60, y: 35, width: 50, height: 25 });
    expect(resize(box, 'nw', { x: 500, y: 500 }).height).toBe(16);
  });

  it('knows a picture by its contents', () => {
    expect(pictureType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(pictureType(new TextEncoder().encode('<svg onload="alert(1)">'))).toBeNull();
    expect(pictureType(new Uint8Array())).toBeNull();
  });
});

describe('camera', () => {
  it('keeps the point under the pointer still while zooming', () => {
    const camera = { x: 30, y: -20, zoom: 0.8 };
    const pointer = { x: 200, y: 120 };
    const before = toCanvas(camera, pointer);
    const after = toCanvas(zoomAt(camera, pointer, 1.7), pointer);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('fits a box on screen', () => {
    const camera = cameraFor({ x: -500, y: 0, width: 2000, height: 1000 }, 800, 600);
    const left = toScreen(camera, { x: -500, y: 500 });
    expect(left.x).toBeCloseTo(40);
    expect(left.y).toBeCloseTo(300);
  });
});

describe('when the server has lost the canvas', () => {
  const box = { x: 0, y: 0, width: 40, height: 20 };
  const picture = new Blob(['a picture']);

  /** A server that can lose its memory, as a real one does whenever it restarts. */
  function forgetful() {
    let room = localBackend();
    const cut = new Set<() => void>();
    const backend: Backend = {
      connect: (who, handlers) => {
        const connection = room.connect(who, handlers);
        cut.add(connection.close);
        return connection;
      },
      upload: (...args) => room.upload(...args),
      download: (file) => room.download(file),
    };
    const restart = () => {
      const closing = [...cut];
      cut.clear();
      room = localBackend();
      for (const close of closing) close();
    };
    return { backend, restart };
  }

  it.each([['the person who added the picture', 0.9], ['someone else', 0]])('is handed back by %s', async (_, wait) => {
    const { backend, restart } = forgetful();
    const [alice, bob] = [new CanvasClient(backend, ids()), new CanvasClient(backend, ids())];
    alice.start();
    bob.start();
    await settle();
    for (let i = 0; i < 250; i++) {
      draw(alice, [i, 0], [i, 9]);
      await settle(30);
    }
    await alice.addPicture(picture, box);
    await settle();
    const before = drawn(alice);

    // The wait before reconnecting is random. This decides who gets there first.
    restart();
    vi.spyOn(Math, 'random').mockReturnValueOnce(1 - wait).mockReturnValueOnce(wait);
    await settle(5000);
    const carol = new CanvasClient(backend, ids());
    carol.start();
    await settle();
    expect(before).toHaveLength(251);
    for (const person of [alice, bob, carol]) {
      expect(drawn(person)).toEqual(before);
      expect(person.unsent).toBe(0);
    }
    const [file] = drawn(carol).flatMap((item) => (item.kind === 'picture' ? [item.file] : []));
    expect(await (await carol.picture(file)).text()).toBe('a picture');
  });

  it('keeps what was drawn and deleted while it was away', async () => {
    const { backend, restart } = forgetful();
    const alice = new CanvasClient(backend, ids());
    alice.start();
    await settle();
    draw(alice, [1, 1]);
    const id = await alice.addPicture(picture, box);
    await settle();
    restart();
    draw(alice, [2, 2]);
    alice.remove(id);
    await settle(5000);
    const bob = new CanvasClient(backend, ids());
    bob.start();
    await settle();
    expect(drawn(bob).map((item) => (item as Stroke).points[0])).toEqual([1, 2]);
  });

  it('opens a saved canvas the same way', async () => {
    const { alice } = await twoPeople();
    draw(alice, [1, 1]);
    await alice.addPicture(picture, box);
    const save = await alice.copy();

    const backend = localBackend();
    const later = new CanvasClient(backend, ids());
    later.start(save);
    const friend = new CanvasClient(backend, ids());
    await settle();
    friend.start();
    await settle();
    expect(drawn(friend)).toHaveLength(2);
    expect(drawn(friend)).toEqual(drawn(later));
    expect(later.unsaved).toBe(false);
  });

  it('doesn’t put a saved copy over what other people are doing, unless asked', async () => {
    const { alice, bob, backend } = await twoPeople();
    draw(alice, [1, 1]);
    const save = await alice.copy();
    alice.undo();
    draw(bob, [2, 2]);
    await settle();
    const carol = new CanvasClient(backend, ids());
    carol.start(save);
    await settle();
    expect(drawn(carol)).toEqual(drawn(bob));
    expect(carol.notice).toContain('already open');
    carol.bring(save);
    await settle();
    expect(drawn(bob)).toHaveLength(2);
  });
});

describe('a full canvas', () => {
  it('refuses more, until something is deleted', async () => {
    const { alice, bob, backend } = await twoPeople();
    const who = ids();
    backend.connect(who, quiet);
    await settle();
    const big = new Blob([new Uint8Array(LIMITS.canvasBytes - 5000)]);
    await backend.upload(who, 'big-picture', big);
    const long = Array.from({ length: 400 }, (_, i): [number, number] => [i, i]);
    draw(alice, ...long);
    await settle();
    expect(bob.items.size).toBe(0);
    expect(alice.items.size).toBe(0);
    expect(alice.notice).toContain('full');
    draw(alice, [1, 1]);
    await settle();
    expect(bob.items.size).toBe(1);
    // Nothing uses the big one, so it makes way.
    await expect(backend.upload(who, 'small-one', new Blob([new Uint8Array(9000)]))).resolves.toBeUndefined();
  });
});

describe('people', () => {
  it('hangs up when nobody does anything, and carries on when they do', async () => {
    const { alice, bob } = await twoPeople();
    draw(alice, [1, 1]);
    await settle(9 * 60_000);
    expect(alice.status).toBe('online');
    await settle(2 * 60_000);
    expect([alice.status, bob.status]).toEqual(['resting', 'resting']);
    draw(bob, [2, 2]);
    alice.active();
    await settle();
    expect([alice.status, bob.status]).toEqual(['online', 'online']);
    expect(drawn(alice)).toHaveLength(2);
    expect(drawn(bob)).toEqual(drawn(alice));
  });

  it('names a browser the same way every time', () => {
    const id = crypto.randomUUID();
    expect(nameFor(id)).toMatch(/^[a-z]+-[a-z]+-[1-9]\d?$/);
    expect(nameFor(id)).toBe(nameFor(id));
    expect(new Set(Array.from({ length: 200 }, () => nameFor(crypto.randomUUID()))).size).toBeGreaterThan(190);
  });

  it('stops collecting a stroke that never ends', async () => {
    const { alice, backend } = await twoPeople();
    const mallory = backend.connect(ids(), quiet);
    await settle();
    const live = { kind: 'stroke', id: 'endless-stroke', ...pen, points: Array<number>(LIMITS.pointsPerStroke).fill(1) } as const;
    for (let i = 0; i < 10; i++) mallory.send({ type: 'live', live: { ...live, points: [...live.points] } });
    const [seen] = [...alice.live.values()];
    expect(seen.kind === 'stroke' && seen.points.length).toBe(LIMITS.pointsPerStroke * 2);
  });

  it('replaces a dead connection when the same page comes back', async () => {
    const { alice, backend } = await twoPeople();
    const who = ids();
    const close = vi.fn();
    backend.connect(who, { ...quiet, close });
    await settle();
    backend.connect(who, quiet);
    await settle();
    expect(close).toHaveBeenCalledOnce();
    expect(alice.people).toHaveLength(3);
  });

  it('turns people away when it is full', async () => {
    const { backend } = await twoPeople();
    for (let i = 2; i < LIMITS.people; i++) backend.connect(ids(), { ...quiet });
    const close = vi.fn();
    await settle();
    backend.connect(ids(), { ...quiet, close });
    await settle();
    expect(close).toHaveBeenCalledWith('This canvas is full');
  });

  it('cuts off a flood of messages', async () => {
    const backend = localBackend();
    const close = vi.fn();
    const connection = backend.connect(ids(), { ...quiet, close });
    await settle();
    for (let i = 0; i < 500; i++) connection.send({ type: 'cursor', x: i, y: i });
    expect(close).toHaveBeenCalledWith('Too many messages');
  });

  it('notices a connection that has gone silent, and opens another', async () => {
    const backend = localBackend();
    const connect = vi.fn<Backend['connect']>((who, handlers) =>
      ({ ...backend.connect(who, handlers), ping: () => undefined }));
    const client = new CanvasClient({ ...backend, connect }, ids());
    client.start();
    await settle(12_000);
    expect(connect.mock.calls.length).toBeGreaterThan(1);
  });

  it('falls back to this tab when the server never answers', async () => {
    const dead: Backend = {
      ...localBackend(),
      connect: (_, { close }) => {
        queueMicrotask(() => { close(''); });
        return { send: () => undefined, ping: () => undefined, close: () => undefined };
      },
    };
    const client = new CanvasClient(dead, ids(), localBackend());
    client.start();
    await settle(8000);
    expect(client.usingFallback).toBe(true);
    expect(client.status).toBe('online');
  });
});

describe('messages from strangers', () => {
  const stroke = { kind: 'stroke', id: 'abcdefgh', colour: '#000000', erase: false, width: 3, points: [1, 2] };
  const adding = (item: object) => JSON.stringify({ type: 'edit', n: 1, action: { do: 'add', item } });

  it('accepts a good one', () => { expect(parseClientMessage(adding(stroke))).not.toBeNull(); });

  it.each([
    ['nonsense', 'nonsense'],
    ['null', 'null'],
    ['an odd number of coordinates', adding({ ...stroke, points: [1, 2, 3] })],
    ['a coordinate that isn’t a number', adding({ ...stroke, points: [1, null] })],
    ['a point far outside the canvas', adding({ ...stroke, points: [1e9, 0] })],
    ['a colour that isn’t one', adding({ ...stroke, colour: 'url(x)' })],
    ['an enormous pen', adding({ ...stroke, width: 1e4 })],
    ['a picture with a path for a file', adding({ kind: 'picture', id: 'abcdefgh', file: '../../secret', x: 0, y: 0, width: 9, height: 9 })],
    ['an empty chat message', JSON.stringify({ type: 'edit', n: 1, action: { do: 'say', text: '   ' } })],
    ['a very long chat message', JSON.stringify({ type: 'edit', n: 1, action: { do: 'say', text: 'a'.repeat(501) } })],
    ['an edit numbered zero', JSON.stringify({ type: 'edit', n: 0, action: { do: 'remove', id: 'abcdefgh' } })],
  ])('ignores %s', (_, raw) => { expect(parseClientMessage(raw)).toBeNull(); });
});
