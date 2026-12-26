/** Cloudflare Worker entry. Only /api/* reaches it; other paths are static files. */
import { handleRequest } from './api';
import { joinRoom, type OverdubRoom } from './overdub';

export { OverdubRoom } from './overdub';

interface Env {
  OVERDUB: DurableObjectNamespace<OverdubRoom>;
}

export default {
  fetch(request, env, ctx) {
    if (new URL(request.url).pathname.startsWith('/api/overdub/')) return joinRoom(request, env.OVERDUB);
    return handleRequest(request, {
      fetch: (url, init) => fetch(url, init),
      cache: caches.default,
      waitUntil: (promise) => { ctx.waitUntil(promise); },
      now: () => Date.now(),
    });
  },
} satisfies ExportedHandler<Env>;
