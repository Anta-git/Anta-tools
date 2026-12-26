/**
 * The contract between the browser and the Worker, plus the code that turns
 * Open-Meteo's responses into it. Units are metric; the page converts.
 */
export interface Place {
  name: string;
  /** State, province or similar, when known. */
  region: string | null;
  country: string | null;
  latitude: number;
  longitude: number;
}

export interface Forecast {
  /** Times are local to the place, without an offset: "2026-01-31T14:00". */
  current: {
    time: string;
    temperature: number;
    feelsLike: number;
    humidity: number;
    windSpeed: number;
    code: number;
  };
  hourly: { time: string; temperature: number; rainChance: number | null }[];
  daily: { date: string; code: number; high: number; low: number; rainChance: number | null }[];
}

export interface ApiError {
  error: string;
}

/** Thrown when Open-Meteo answers with something we don't recognise. */
export class UnexpectedResponse extends Error {
  constructor(field: string) {
    super(`Unexpected weather data: ${field}`);
    this.name = 'UnexpectedResponse';
  }
}

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Read coordinates from a query string, or return null if they aren't valid.
 * Two decimals is about a kilometre: finer than the forecast, and it lets
 * nearby requests share a cache entry.
 */
export function parseCoordinates(params: URLSearchParams): Coordinates | null {
  const read = (name: string, limit: number) => {
    const raw = params.get(name)?.trim();
    const value = raw ? Number(raw) : NaN;
    return Math.abs(value) <= limit ? Math.round(value * 100) / 100 : null;
  };
  const latitude = read('lat', 90);
  const longitude = read('lon', 180);
  return latitude === null || longitude === null ? null : { latitude, longitude };
}

/** Clean up a place search, or return null if it can't match anything. */
export function parseSearch(params: URLSearchParams): string | null {
  const query = (params.get('q') ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return query.length >= 2 && query.length <= 80 ? query : null;
}

export function forecastUrl({ latitude, longitude }: Coordinates): string {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: latitude.toString(),
    longitude: longitude.toString(),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code',
    hourly: 'temperature_2m,precipitation_probability',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    forecast_hours: '48',
    forecast_days: '7',
    timezone: 'auto',
  }).toString();
  return url.href;
}

export function searchUrl(query: string): string {
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, count: '6', language: 'en', format: 'json' }).toString();
  return url.href;
}

// The parsers below check every field they use, so a change upstream shows up
// as a clear error rather than as "NaN°" on the page.

type Fields = Record<string, unknown>;

function object(value: unknown, field: string): Fields {
  if (typeof value !== 'object' || value === null) throw new UnexpectedResponse(field);
  return value as Fields;
}

function number(value: unknown, field: string): number {
  if (typeof value !== 'number') throw new UnexpectedResponse(field);
  return value;
}

function text(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new UnexpectedResponse(field);
  return value;
}

function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new UnexpectedResponse(field);
  return value;
}

const optionalText = (value: unknown) => (typeof value === 'string' ? value : null);
const optionalNumber = (value: unknown) => (typeof value === 'number' ? value : null);

export function parseForecast(data: unknown): Forecast {
  const root = object(data, 'response');
  const current = object(root.current, 'current');
  const hourly = object(root.hourly, 'hourly');
  const daily = object(root.daily, 'daily');

  const temperatures = list(hourly.temperature_2m, 'hourly.temperature_2m');
  const hourlyRain = list(hourly.precipitation_probability, 'hourly.precipitation_probability');
  const codes = list(daily.weather_code, 'daily.weather_code');
  const highs = list(daily.temperature_2m_max, 'daily.temperature_2m_max');
  const lows = list(daily.temperature_2m_min, 'daily.temperature_2m_min');
  const dailyRain = list(daily.precipitation_probability_max, 'daily.precipitation_probability_max');

  return {
    current: {
      time: text(current.time, 'current.time'),
      temperature: number(current.temperature_2m, 'current.temperature_2m'),
      feelsLike: number(current.apparent_temperature, 'current.apparent_temperature'),
      humidity: number(current.relative_humidity_2m, 'current.relative_humidity_2m'),
      windSpeed: number(current.wind_speed_10m, 'current.wind_speed_10m'),
      code: number(current.weather_code, 'current.weather_code'),
    },
    hourly: list(hourly.time, 'hourly.time').map((time, i) => ({
      time: text(time, 'hourly.time'),
      temperature: number(temperatures[i], 'hourly.temperature_2m'),
      rainChance: optionalNumber(hourlyRain[i]),
    })),
    daily: list(daily.time, 'daily.time').map((date, i) => ({
      date: text(date, 'daily.time'),
      code: number(codes[i], 'daily.weather_code'),
      high: number(highs[i], 'daily.temperature_2m_max'),
      low: number(lows[i], 'daily.temperature_2m_min'),
      rainChance: optionalNumber(dailyRain[i]),
    })),
  };
}

export function parsePlaces(data: unknown): Place[] {
  const { results } = object(data, 'response');
  if (results === undefined) return []; // how the API says "no matches"
  return list(results, 'results').map((entry) => {
    const place = object(entry, 'results');
    return {
      name: text(place.name, 'results.name'),
      region: optionalText(place.admin1),
      country: optionalText(place.country),
      latitude: number(place.latitude, 'results.latitude'),
      longitude: number(place.longitude, 'results.longitude'),
    };
  });
}
