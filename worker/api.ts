/**
 * The read-only weather API:
 *
 *   GET /api/forecast?lat=38.95&lon=-92.33
 *   GET /api/places?q=columbia
 *   GET /api/accuracy            the scorecard (see accuracy/)
 *   GET /api/accuracy/KMCI       recent days at one station
 *
 * Responses are cached at the edge. A fresh copy is returned as is; an older
 * one is refreshed, and still used if the source behind it is down.
 */
import { STATIONS } from '../shared/accuracy';
import {
  forecastUrl,
  parseCoordinates,
  parseForecast,
  parsePlaces,
  parseSearch,
  searchUrl,
  type ApiError,
} from '../shared/weather';
import { readHistory, readScorecard } from './accuracy/report';
import { createTables } from './accuracy/schema';

/** What the handler needs from the platform, so tests can supply their own. */
export interface Platform {
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
  cache: {
    match: (key: string) => Promise<Response | undefined>;
    put: (key: string, response: Response) => Promise<void>;
  };
  db: D1Database;
  /** Whether this visitor can make us ask Open-Meteo again. It only allows us so many requests a day. */
  mayAsk: () => Promise<boolean>;
  waitUntil: (promise: Promise<unknown>) => void;
  now: () => number;
}

interface Source {
  /** Cache key, which has to look like a URL. */
  key: string;
  /** Returns null when there is nothing to show yet. */
  load: (platform: Platform) => Promise<unknown>;
  freshSeconds: number;
}

/** Ask Open-Meteo. The URL is built from cleaned input, so it doubles as the key. */
function openMeteo(url: string, parse: (data: unknown) => unknown, freshSeconds: number): Source {
  const load = async ({ fetch, mayAsk }: Platform) => {
    if (!(await mayAsk())) throw new TooMany();
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Open-Meteo answered ${response.status.toString()}`);
    return parse(await response.json());
  };
  return { key: url, load, freshSeconds };
}

const KEEP_SECONDS = 24 * 60 * 60;
const TIMEOUT_MS = 5000;
const STORED_AT = 'X-Stored-At';

class TooMany extends Error {}

type CacheStatus = 'HIT' | 'MISS' | 'STALE';

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
  });
}

const failure = (status: number, error: string, headers?: Record<string, string>) =>
  json({ error } satisfies ApiError, status, headers);

/** Right after the first deploy, visitors can get here before the collector has made its tables. */
const collected = (read: (db: D1Database) => Promise<unknown>) => async ({ db }: Platform) => {
  await createTables(db);
  return read(db);
};

export async function handleRequest(request: Request, platform: Platform): Promise<Response> {
  const url = new URL(request.url);

  let source: Source;
  switch (url.pathname) {
    case '/api/forecast': {
      const coordinates = parseCoordinates(url.searchParams);
      if (!coordinates) return failure(400, 'lat must be -90 to 90 and lon -180 to 180');
      source = openMeteo(forecastUrl(coordinates), parseForecast, 10 * 60);
      break;
    }
    case '/api/places': {
      const query = parseSearch(url.searchParams);
      if (!query) return failure(400, 'q must be 2 to 80 characters');
      source = openMeteo(searchUrl(query), parsePlaces, KEEP_SECONDS);
      break;
    }
    case '/api/accuracy':
      source = { key: url.origin + url.pathname, load: collected(readScorecard), freshSeconds: 5 * 60 };
      break;
    default: {
      const station = STATIONS.find(({ id }) => url.pathname === `/api/accuracy/${id}`);
      if (!station) return failure(404, 'No such endpoint');
      source = { key: url.origin + url.pathname, load: collected((db) => readHistory(db, station.id)), freshSeconds: 5 * 60 };
    }
  }

  if (request.method !== 'GET') return failure(405, 'Only GET is supported', { Allow: 'GET' });
  return cached(source, platform);
}

async function cached({ key, load, freshSeconds }: Source, platform: Platform): Promise<Response> {
  const reply = (body: unknown, status: CacheStatus) => json(body, 200, { 'X-Cache': status });

  const stored = await platform.cache.match(key);
  if (stored) {
    const age = platform.now() - Number(stored.headers.get(STORED_AT));
    if (age < freshSeconds * 1000) return reply(await stored.json(), 'HIT');
  }

  try {
    const body = await load(platform);
    if (body === null) return failure(404, 'Nothing has been collected yet');

    platform.waitUntil(
      platform.cache.put(
        key,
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
    const limited = error instanceof TooMany;
    if (!limited) console.error('Loading failed', error);
    if (stored) return reply(await stored.json(), 'STALE');
    if (limited) return failure(429, 'Too many requests. Wait a minute and try again.', { 'Retry-After': '60' });
    return failure(502, 'The weather service is unavailable');
  }
}
