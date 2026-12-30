import type { Scorecard, StationHistory } from '../../../shared/accuracy';
import {
  forecastUrl,
  parseForecast,
  parsePlaces,
  searchUrl,
  type Coordinates,
  type Forecast,
  type Place,
} from '../../../shared/weather';

export interface Loaded<T> {
  data: T;
  /** Where the answer came from, shown on the page. */
  source: string;
}

const sources: Record<string, string> = {
  HIT: 'edge cache',
  MISS: 'Open-Meteo, through the API',
  STALE: 'an older cached copy, because Open-Meteo is not responding',
};

/**
 * Ask our API first. If it can't reach Open-Meteo, which limits requests by IP
 * address and sees many Workers behind the same ones, ask from the browser. The
 * same goes if our API says this visitor has asked too often.
 */
async function load<T>(
  path: string,
  upstream: string,
  parse: (data: unknown) => T,
  signal: AbortSignal,
): Promise<Loaded<T>> {
  const response = await fetch(path, { signal });
  if (response.ok) {
    const data = (await response.json()) as T;
    return { data, source: sources[response.headers.get('X-Cache') ?? ''] ?? 'the API' };
  }
  if (response.status !== 502 && response.status !== 429) throw new Error(`Request failed (${response.status.toString()})`);

  const direct = await fetch(upstream, { signal });
  if (!direct.ok) throw new Error(`Request failed (${direct.status.toString()})`);
  return { data: parse(await direct.json()), source: 'Open-Meteo, directly' };
}

export function loadForecast(at: Coordinates, signal: AbortSignal): Promise<Loaded<Forecast>> {
  const query = new URLSearchParams({ lat: at.latitude.toString(), lon: at.longitude.toString() });
  return load(`/api/forecast?${query.toString()}`, forecastUrl(at), parseForecast, signal);
}

export function searchPlaces(query: string, signal: AbortSignal): Promise<Loaded<Place[]>> {
  return load(`/api/places?${new URLSearchParams({ q: query }).toString()}`, searchUrl(query), parsePlaces, signal);
}

/** Null means the collector hasn't stored anything yet. */
async function loadCollected<T>(path: string, signal: AbortSignal): Promise<T | null> {
  const response = await fetch(path, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Request failed (${response.status.toString()})`);
  return (await response.json()) as T;
}

export const loadScorecard = (path: string, signal: AbortSignal) => loadCollected<Scorecard>(path, signal);
export const loadHistory = (path: string, signal: AbortSignal) => loadCollected<StationHistory>(path, signal);
