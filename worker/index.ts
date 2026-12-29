/** Cloudflare Worker entry. Only /api/* reaches it; other paths are static files. */
import { STATIONS } from '../shared/accuracy';
import { runCollector } from './accuracy/collect';
import { addressKey } from './address';
import { handleRequest } from './api';
import { handleCanvas, type CanvasEnv } from './canvas';

export { CanvasRoom } from './canvas';

interface Env extends CanvasEnv {
  DB: D1Database;
  /** How often one address can make us ask Open-Meteo. Set in wrangler.jsonc. */
  LOOKUPS: RateLimit;
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith('/api/canvas/')) return handleCanvas(request, env);
    return handleRequest(request, {
      fetch: (url, init) => fetch(url, init),
      cache: caches.default,
      db: env.DB,
      mayAsk: async () => (await env.LOOKUPS.limit({ key: addressKey(request) })).success,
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
