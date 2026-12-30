# Canvas

A canvas that everyone with the link can draw on at once, with pictures and a chat. There are no accounts.
Each browser gets a name like `quiet-otter-42`.

| File | Job |
| --- | --- |
| [`shared/canvas/model.ts`](../../../shared/canvas/model.ts) | What's on a canvas, and the three ways it can change |
| [`shared/canvas/protocol.ts`](../../../shared/canvas/protocol.ts) | The messages, the limits, and the checks on anything a browser sends |
| [`shared/canvas/room.ts`](../../../shared/canvas/room.ts) | Puts edits in order and passes them on. No networking in it. |
| [`worker/canvas.ts`](../../../worker/canvas.ts) | Runs a room in a Durable Object, over WebSockets |
| [`client.ts`](client.ts) | One person's copy: what's confirmed, what isn't yet, undo, reconnecting |
| [`saves.ts`](saves.ts) | Canvases saved in this browser |
| [`painter.ts`](painter.ts) | Draws it |
| [`Board.tsx`](Board.tsx) | Mouse, touch, keyboard and paste |

## How edits work

The server decides the order. Your own edits show up immediately, painted over the last canvas the server
confirmed, and stop being "pending" when the server repeats them back. Edits are numbered per page. After a
lost connection the page sends its unconfirmed edits again, and the server skips numbers it has already seen.

If two people move the same picture, the edit that reaches the server last wins. I didn't use a CRDT
library, because those are for merging copies when no server is in charge, and here one always is.

A stroke in progress is sent in small pieces, which others see but which aren't part of the canvas. Only the
finished stroke is.

Undo stores the opposite of each thing you did, so it never undoes someone else's work.

## Nothing is stored

The server keeps a canvas in memory while people have it open, and forgets it shortly after the last one leaves.
There's no database to fill up or clean.

A server can restart at any time, though, and that would wipe a canvas people are still using. Every page already
has a full copy, so when one reconnects and the server says the canvas is new, it hands its copy back. Several
pages can do that at once, because an item that's already there is skipped. If something is deleted in the same
second or two, another page's copy can bring it back.

Opening a saved canvas is the same thing: the page starts with a copy from IndexedDB instead of an empty one. If
other people are already on that canvas, theirs is kept, and you can add what's missing from yours.

Chat isn't saved.

Cloudflare can put a Durable Object to sleep while its WebSockets stay open, but that clears its memory, so I
don't use it. A canvas costs running time for as long as it's open. Pages hang up after ten minutes with nothing
happening, and come back when you move the mouse.

## Pictures

The browser redraws a picture at 1600 pixels or less before sending it. That also removes hidden details such
as the place a photo was taken. The server checks the first bytes to see what the file really is, and won't
take SVG because it can carry scripts. Pictures sit under the ink, so the eraser never touches them.

## Limits

- 20 people, 5,000 items and 60 pictures to a canvas, 1.5 MB a picture, and 20 MB altogether.
- Each connection has a message limit, and each address can open 30 canvases a minute. A home IPv6 network counts as one address.
- Cloudflare's free plan runs out after about 28 hours of open canvases a day, added together. The canvas then
  stops until midnight UTC.
- Anyone with the link can draw, delete and chat. There is no moderation, which is why there's no public canvas.
- Saves stay in one browser, and go if you clear its data. Safari also clears them if you don't visit for a week.
