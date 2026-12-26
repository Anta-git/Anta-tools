# Canvas

A canvas that everyone with the link can draw on at once, with pictures and a chat. There are no accounts.
Each browser gets a name like `quiet-otter-42`.

| File | Job |
| --- | --- |
| [`shared/canvas/model.ts`](../../../shared/canvas/model.ts) | What's on a canvas, and the three ways it can change |
| [`shared/canvas/protocol.ts`](../../../shared/canvas/protocol.ts) | The messages, the limits, and the checks on anything a browser sends |
| [`shared/canvas/room.ts`](../../../shared/canvas/room.ts) | Puts edits in order and passes them on. No networking in it. |
| [`worker/canvas.ts`](../../../worker/canvas.ts) | Runs a room in a Durable Object, over WebSockets, with SQLite behind it |
| [`client.ts`](client.ts) | One person's copy: what's confirmed, what isn't yet, undo, reconnecting |
| [`painter.ts`](painter.ts) | Draws it |
| [`Board.tsx`](Board.tsx) | Mouse, touch, keyboard and paste |

## How edits work

The server decides the order. Your own edits show up immediately, painted over the last canvas the server
confirmed, and stop being "pending" when the server repeats them back. Edits are numbered per page. After a
lost connection the page sends its unconfirmed edits again, and the server skips numbers it has already seen.

If two people move the same picture, the edit that reaches the server last wins. I didn't use a CRDT
library, because those are for merging copies when no server is in charge, and here one always is.

A stroke in progress is sent in small pieces that are never saved. Only the finished stroke is written to the
database, so a stroke costs a handful of writes however long it is.

Undo stores the opposite of each thing you did, so it never undoes someone else's work.

## Pictures

The browser redraws a picture at 1600 pixels or less before sending it. That also removes hidden details such
as the place a photo was taken. The server checks the first bytes to see what the file really is, and won't
take SVG because it can carry scripts. Pictures sit under the ink, so the eraser never touches them.

## Limits

- 20 people, 5,000 items and 60 pictures to a canvas, and 1.5 MB a picture. Each connection has a message limit.
- Anyone with the link can draw, delete and chat. There is no moderation, which is why there's no public canvas.
- A canvas nobody has opened for 30 days is deleted.
