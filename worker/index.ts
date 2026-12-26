/** Cloudflare Worker entry. Only /api/* reaches it; other paths are static files. */
import { handleRequest } from './api';
import { handleCanvas, type CanvasRoom } from './canvas';

export { CanvasRoom } from './canvas';

interface Env {
  CANVAS: DurableObjectNamespace<CanvasRoom>;
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith('/api/canvas/')) return handleCanvas(request, env.CANVAS);
    return handleRequest(request, {
      fetch: (url, init) => fetch(url, init),
      cache: caches.default,
      waitUntil: (promise) => { ctx.waitUntil(promise); },
      now: () => Date.now(),
    });
  },
} satisfies ExportedHandler<Env>;
