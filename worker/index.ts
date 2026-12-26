/** Cloudflare Worker entry. Only /api/* reaches it; other paths are static files. */
import { STATIONS } from '../shared/accuracy';
import { runCollector } from './accuracy/collect';
import { handleRequest } from './api';
import { handleCanvas, type CanvasRoom } from './canvas';

export { CanvasRoom } from './canvas';

interface Env {
  CANVAS: DurableObjectNamespace<CanvasRoom>;
  DB: D1Database;
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith('/api/canvas/')) return handleCanvas(request, env.CANVAS);
    return handleRequest(request, {
      fetch: (url, init) => fetch(url, init),
      cache: caches.default,
      db: env.DB,
      waitUntil: (promise) => { ctx.waitUntil(promise); },
      now: () => Date.now(),
    });
  },

  async scheduled(_event, env) {
    const result = await runCollector({
      db: env.DB,
      stations: STATIONS,
      fetch: (url, init) => fetch(url, init),
      now: () => Date.now(),
      random: Math.random,
    });
    console.log(JSON.stringify({ message: 'Collector finished', ...result }));
  },
} satisfies ExportedHandler<Env>;
