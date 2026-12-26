/**
 * A small read-only weather API:
 *
 *   GET /api/forecast?lat=38.95&lon=-92.33
 *   GET /api/places?q=columbia
 *
 * Responses are cached at the edge. A fresh copy is returned as is; an older
 * one is refreshed, and still used if Open-Meteo is down or rate limiting us.
 */
import {
  forecastUrl,
  parseCoordinates,
  parseForecast,
  parsePlaces,
  parseSearch,
  searchUrl,
  type ApiError,
} from '../shared/weather';

/** What the handler needs from the platform, so tests can supply their own. */
export interface Platform {
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
  cache: {
    match: (key: string) => Promise<Response | undefined>;
    put: (key: string, response: Response) => Promise<void>;
  };
  waitUntil: (promise: Promise<unknown>) => void;
  now: () => number;
}

interface Source {
  upstream: string;
  parse: (data: unknown) => unknown;
  freshSeconds: number;
}

const KEEP_SECONDS = 24 * 60 * 60;
const TIMEOUT_MS = 5000;
const STORED_AT = 'X-Stored-At';

type CacheStatus = 'HIT' | 'MISS' | 'STALE';

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

const failure = (status: number, error: string, headers?: Record<string, string>) =>
  json({ error } satisfies ApiError, status, headers);

export async function handleRequest(request: Request, platform: Platform): Promise<Response> {
  const url = new URL(request.url);

  let source: Source;
  switch (url.pathname) {
    case '/api/forecast': {
      const coordinates = parseCoordinates(url.searchParams);
      if (!coordinates) return failure(400, 'lat must be -90 to 90 and lon -180 to 180');
      source = { upstream: forecastUrl(coordinates), parse: parseForecast, freshSeconds: 10 * 60 };
      break;
    }
    case '/api/places': {
      const query = parseSearch(url.searchParams);
      if (!query) return failure(400, 'q must be 2 to 80 characters');
      source = { upstream: searchUrl(query), parse: parsePlaces, freshSeconds: KEEP_SECONDS };
      break;
    }
    default:
      return failure(404, 'No such endpoint');
  }

  if (request.method !== 'GET') return failure(405, 'Only GET is supported', { Allow: 'GET' });
  return cached(source, platform);
}

async function cached({ upstream, parse, freshSeconds }: Source, platform: Platform): Promise<Response> {
  const reply = (body: unknown, status: CacheStatus) => json(body, 200, { 'X-Cache': status });

  // The upstream URL is built from cleaned input, so it doubles as the key.
  const stored = await platform.cache.match(upstream);
  if (stored) {
    const age = platform.now() - Number(stored.headers.get(STORED_AT));
    if (age < freshSeconds * 1000) return reply(await stored.json(), 'HIT');
  }

  try {
    const response = await platform.fetch(upstream, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status.toString()}`);
    const body = parse(await response.json());

    platform.waitUntil(
      platform.cache.put(
        upstream,
        Response.json(body, {
          headers: {
            'Cache-Control': `public, max-age=${KEEP_SECONDS.toString()}`,
            [STORED_AT]: platform.now().toString(),
          },
        }),
      ),
    );
    return reply(body, 'MISS');
  } catch (error) {
    console.error('Upstream request failed', error);
    if (stored) return reply(await stored.json(), 'STALE');
    return failure(502, 'The weather service is unavailable');
  }
}
