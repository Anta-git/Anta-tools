/** Cloudflare Worker entry. Only /api/* reaches it; other paths are static files. */
import { handleRequest } from './api';

export default {
  fetch(request, _env, ctx) {
    return handleRequest(request, {
      fetch: (url, init) => fetch(url, init),
      cache: caches.default,
      waitUntil: (promise) => { ctx.waitUntil(promise); },
      now: () => Date.now(),
    });
  },
} satisfies ExportedHandler;
