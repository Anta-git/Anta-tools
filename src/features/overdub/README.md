# Overdub

A 32-step loop that several people can draw on and hear at the same time.

## The parts

| File | Job |
| --- | --- |
| [`shared/overdub/room.ts`](../../../shared/overdub/room.ts) | Puts edits in order, keeps the clock, limits floods. No networking in it. |
| [`worker/overdub.ts`](../../../worker/overdub.ts) | Runs a `Room` in a Durable Object over WebSockets, and saves it. |
| [`client.ts`](client.ts) | One player's copy of the room: what's confirmed, what isn't yet, and reconnecting. |
| [`clock.ts`](clock.ts) | Works out the room's time from pings. |
| [`player.ts`](player.ts) | Books notes on the audio clock slightly ahead of time. |
| [`synth.ts`](synth.ts) | Makes the sounds. |
| [`draw.ts`](draw.ts) | Draws the sheet. |

## Staying in time

Computer clocks can be seconds apart. A client pings the room a few times when it joins, and keeps the
answer from the quickest round trip, which can be wrong by at most half that trip. The room only shares a
tempo and the time that step 0 happened. From those, each client works out every beat by itself, so a slow
network doesn't make the music stutter.

## Editing together

The server decides the order of edits. A client paints its own unconfirmed edits on top of the confirmed
sheet, so drawing feels instant, and drops each one when the server repeats it back. If two people change
the same cell, whichever edit reached the server last wins.

Edits are numbered per client. After a reconnect the client sends the unconfirmed ones again, and the server
skips any number it has already applied.

I didn't use a CRDT library. Those are for merging copies without a server in charge, and here there always
is one.

## Limits

- 12 players to a room. A room nobody has opened for 30 days is deleted.
- Two people tapping one cell at the same moment is settled by arrival order, not by who tapped first.
- Bluetooth headphones add a delay the browser doesn't always report, so they can sound late.
