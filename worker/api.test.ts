import { describe, expect, it, vi } from 'vitest';
import { handleRequest, type Platform } from './api';
import { openMeteoForecast } from '../shared/fixtures';

function setup(upstream: () => Response) {
  const store = new Map<string, Response>();
  let time = 1_000_000;
  let allowed = true;
  const fetch = vi.fn<Platform['fetch']>(() => Promise.resolve(upstream()));
  const platform: Platform = {
    fetch,
    db: undefined as unknown as D1Database, // the scorecard has its own tests, with a real one
    cache: {
      match: (key) => Promise.resolve(store.get(key)?.clone()),
      put: (key, response) => {
        store.set(key, response);
        return Promise.resolve();
      },
    },
    mayAsk: () => Promise.resolve(allowed),
    waitUntil: () => undefined,
    now: () => time,
  };
  return {
    fetch,
    stopAsking: () => { allowed = false; },
    advanceMinutes: (minutes: number) => { time += minutes * 60_000; },
    get: (path: string, init?: RequestInit) =>
      handleRequest(new Request(`https://example.com${path}`, init), platform),
  };
}

const forecast = '/api/forecast?lat=38.951&lon=-92.334';

describe('weather API', () => {
  it('returns a parsed forecast, then serves it from the cache', async () => {
    const api = setup(() => Response.json(openMeteoForecast));
    const first = await api.get(forecast);
    expect(first.headers.get('X-Cache')).toBe('MISS');
    expect(await first.json()).toMatchObject({ current: { temperature: 4.2 } });

    const second = await api.get(forecast);
    expect(second.headers.get('X-Cache')).toBe('HIT');
    expect(api.fetch).toHaveBeenCalledOnce();
  });

  it('shares a cache entry between nearby coordinates', async () => {
    const api = setup(() => Response.json(openMeteoForecast));
    await api.get(forecast);
    const nearby = await api.get('/api/forecast?lat=38.9489&lon=-92.3301');
    expect(nearby.headers.get('X-Cache')).toBe('HIT');
  });

  it('stops asking for a visitor who has asked too often, but still serves what it has', async () => {
    const api = setup(() => Response.json(openMeteoForecast));
    await api.get(forecast);
    api.stopAsking();
    expect((await api.get(forecast)).headers.get('X-Cache')).toBe('HIT');
    api.advanceMinutes(11);
    expect((await api.get(forecast)).headers.get('X-Cache')).toBe('STALE');
    expect((await api.get('/api/forecast?lat=1&lon=1')).status).toBe(429);
    expect(api.fetch).toHaveBeenCalledOnce();
  });

  it('refreshes an old forecast, or serves it if the refresh fails', async () => {
    let up = true;
    const api = setup(() => (up ? Response.json(openMeteoForecast) : new Response('', { status: 429 })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await api.get(forecast);

    api.advanceMinutes(11);
    expect((await api.get(forecast)).headers.get('X-Cache')).toBe('MISS');

    up = false;
    api.advanceMinutes(11);
    const stale = await api.get(forecast);
    expect(stale.status).toBe(200);
    expect(stale.headers.get('X-Cache')).toBe('STALE');
  });

  it('reports a failure when there is nothing to fall back on', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const down = setup(() => new Response('', { status: 500 }));
    expect((await down.get(forecast)).status).toBe(502);
    const changed = setup(() => Response.json({ surprise: true }));
    expect((await changed.get(forecast)).status).toBe(502);
  });

  it.each(['/api/forecast', '/api/forecast?lat=91&lon=0', '/api/forecast?lat=&lon=', '/api/places?q=a'])(
    'rejects %s without calling upstream',
    async (path) => {
      const api = setup(() => Response.json({}));
      expect((await api.get(path)).status).toBe(400);
      expect(api.fetch).not.toHaveBeenCalled();
    },
  );

  it('answers unknown paths and methods', async () => {
    const api = setup(() => Response.json({}));
    expect((await api.get('/api/nope')).status).toBe(404);
    expect((await api.get(forecast, { method: 'POST' })).status).toBe(405);
  });

  it('returns an empty list when no place matches', async () => {
    const api = setup(() => Response.json({ generationtime_ms: 0.4 }));
    expect(await (await api.get('/api/places?q=zzzz')).json()).toEqual([]);
  });
});
