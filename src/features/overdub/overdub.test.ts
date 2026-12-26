import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseClientMessage } from '../../../shared/overdub/protocol';
import { CELL_COUNT, cellAt, filledCells, noteLength, positionOf, sheetFrom, type Position } from '../../../shared/overdub/sheet';
import { retime, stepsElapsed } from '../../../shared/overdub/timing';
import { RoomClient } from './client';
import { RoomClock } from './clock';
import { createLocalRoom, withDelay, type Connect } from './connection';
import { notesAt } from './player';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const settle = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);
const empty = (client: RoomClient, count: number) =>
  Array.from({ length: CELL_COUNT }, (_, cell) => cell).filter((cell) => !client.view[cell]).slice(0, count);

async function twoPlayers(first?: Connect) {
  const room = createLocalRoom();
  const alice = new RoomClient(first ?? room);
  const slow = withDelay(room);
  const bob = new RoomClient(slow.connect);
  alice.start();
  bob.start();
  await settle();
  return { alice, bob, slow, room };
}

describe('sheet', () => {
  it('numbers every cell exactly once', () => {
    const cells = Array.from({ length: CELL_COUNT }, (_, cell) => cell);
    expect(cells.map((cell) => cellAt(positionOf(cell)))).toEqual(cells);
  });

  it('joins bass cells into one note but strikes each key', () => {
    const run = (layer: number) => [4, 5, 6].map((step): Position => ({ layer, row: 2, step }));
    const lengths = (layer: number) => {
      const sheet = sheetFrom(run(layer).map(cellAt));
      return run(layer).map((position) => noteLength(sheet, position));
    };
    expect(lengths(0)).toEqual([3, 0, 0]);
    expect(lengths(1)).toEqual([1, 1, 1]);
  });

  it('finds the notes that start on a step', () => {
    const note = { layer: 2, row: 7, step: 9 };
    expect(notesAt(sheetFrom([cellAt(note), cellAt({ ...note, step: 10 })]), 9)).toEqual([{ ...note, length: 2 }]);
  });
});

describe('timing', () => {
  it('keeps the playhead still when the tempo changes', () => {
    const before = { bpm: 96, epoch: 1000 };
    const after = retime(before, 140, 54_321);
    expect(stepsElapsed(after, 54_321)).toBeCloseTo(stepsElapsed(before, 54_321));
  });

  it('trusts the quickest ping', () => {
    const clock = new RoomClock();
    // The room is 5000 ms ahead. The first reply was held up on its way back.
    clock.add(0, 5010, 400);
    clock.add(1000, 6010, 1020);
    clock.add(2000, 7150, 2160);
    expect(clock.roomTime(3000)).toBe(8000);
    expect(clock.localTime(8000)).toBe(3000);
  });
});

describe('playing together', () => {
  it('shows an edit at once to its author, and to the other player after the delay', async () => {
    const { alice, bob, slow } = await twoPlayers();
    slow.setDelay(500);
    const [cell = 0] = empty(alice, 1);
    alice.paint([cell], true);
    expect(alice.view[cell]).toBe(1);
    await settle(400);
    expect(bob.view[cell]).toBe(0);
    await settle(400);
    expect(bob.view[cell]).toBe(1);
  });

  it('ends on the same sheet when both change the same cell', async () => {
    const { alice, bob, slow } = await twoPlayers();
    slow.setDelay(300);
    const [cell = 0] = empty(alice, 1);
    alice.paint([cell], true);
    await settle(100);
    alice.paint([cell], false);
    bob.paint([cell], true);
    await settle(2000);
    expect(alice.view).toEqual(bob.view);
    expect(alice.view[cell]).toBe(1);
  });

  it('keeps what you draw while disconnected', async () => {
    const { alice, bob } = await twoPlayers();
    const cells = empty(alice, 600);
    bob.stop();
    bob.paint(cells, true);
    await settle();
    expect(alice.view[cells[0] ?? 0]).toBe(0);
    bob.start();
    await settle();
    expect(filledCells(alice.view)).toEqual(expect.arrayContaining(cells));
    expect(bob.pendingCells).toBe(0);
  });

  it('does not replay an edit whose confirmation was lost', async () => {
    const { alice, bob, slow } = await twoPlayers();
    const [cell = 0] = empty(alice, 1);
    slow.setDelay(200);
    bob.paint([cell], true);
    await settle(300); // The room has the edit, but Bob hasn't heard so yet.
    expect(alice.view[cell]).toBe(1);
    expect(bob.pendingCells).toBe(1);
    bob.stop();
    alice.paint([cell], false);
    await settle();
    bob.start();
    await settle(2000);
    expect(bob.view[cell]).toBe(0);
    expect(alice.view[cell]).toBe(0);
  });

  it('undoes your last stroke but not what someone changed since', async () => {
    const { alice, bob } = await twoPlayers();
    const [first = 0, second = 0] = empty(alice, 2);
    alice.beginStroke(true);
    alice.paint([first, second], true);
    await settle();
    bob.paint([first], false);
    await settle();
    bob.paint([first], true);
    bob.paint([second], false);
    await settle();
    alice.undo();
    await settle();
    expect([bob.view[first], bob.view[second]]).toEqual([0, 0]);
  });

  it('agrees after a lot of random drawing over a bad connection', async () => {
    let seed = 7;
    const random = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    const { alice, bob, slow } = await twoPlayers();
    for (let i = 0; i < 400; i++) {
      slow.setDelay(random(400));
      const who = random(2) ? alice : bob;
      who.paint(Array.from({ length: 1 + random(8) }, () => random(60)), random(2) === 1);
      if (random(20) === 0) bob.stop();
      if (random(5) === 0 && bob.status === 'offline') bob.start();
      await settle(random(120));
    }
    if (bob.status === 'offline') bob.start();
    await settle(5000);
    expect(bob.pendingCells).toBe(0);
    expect(alice.view).toEqual(bob.view);
  });

  it('replaces a dead connection when the same player comes back', async () => {
    const room = createLocalRoom();
    const watcher = new RoomClient(room);
    watcher.start();
    const quiet = { message: () => undefined, close: vi.fn() };
    room('same-client', quiet);
    await settle();
    expect(watcher.players).toEqual([1, 2]);
    room('same-client', { message: () => undefined, close: () => undefined });
    await settle();
    expect(quiet.close).toHaveBeenCalled();
    expect(watcher.players).toEqual([1, 2]);
  });

  it('drops a player who has gone quiet', async () => {
    const room = createLocalRoom();
    const watcher = new RoomClient(room);
    watcher.start();
    room('gone-client', { message: () => undefined, close: () => undefined });
    await settle(100_000);
    expect(watcher.players).toEqual([1, 2]);
    await settle(100_000);
    expect(watcher.players).toEqual([1]);
  });

  it('falls back to a room in the tab when the server never answers', async () => {
    const refuse: Connect = (_, { close }) => {
      queueMicrotask(close);
      return { send: () => undefined, close: () => undefined };
    };
    const client = new RoomClient(refuse, createLocalRoom());
    client.start();
    await settle(3000);
    expect(client.usingFallback).toBe(true);
    expect(client.status).toBe('online');
  });
});

describe('messages from strangers', () => {
  it.each([
    'nonsense', '[]', 'null', '{"type":"edit"}',
    '{"type":"edit","n":1,"cells":[-1],"on":true}',
    '{"type":"edit","n":1,"cells":[99999],"on":true}',
    '{"type":"edit","n":0,"cells":[1],"on":true}',
    '{"type":"tempo","bpm":9000}',
    '{"type":"cursor"}',
  ])('ignores %s', (raw) => { expect(parseClientMessage(raw)).toBeNull(); });
});
