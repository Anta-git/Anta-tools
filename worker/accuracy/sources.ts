/** Where the numbers come from: URLs to ask, and checks on what comes back. */
import { LEADS, MODELS, type Model, type Station } from '../../shared/accuracy';
import { list, number, object, optionalNumber, text } from '../../shared/fields';
import { DAY } from './jobs';

const HOUR = 60 * 60;
/** How far from the hour a report may be and still stand for it. */
const TOLERANCE = 20 * 60;

export interface Observation {
  hour: number;
  temperature: number;
}

export interface ForecastRow {
  hour: number;
  model: Model;
  /** Temperature by lead, one day ahead first. */
  leads: (number | null)[];
}

const isoDay = (day: number) => new Date(day * DAY * 1000).toISOString().slice(0, 10);

/** Airport weather reports from the US Aviation Weather Center, which carries the whole world. */
export function observationsUrl(station: string, day: number): string {
  const url = new URL('https://aviationweather.gov/api/data/metar');
  // Reports are asked for by end time and length. Half an hour past midnight
  // and 25 hours back covers the edges of the first and last hour.
  const end = new Date(((day + 1) * DAY + HOUR / 2) * 1000).toISOString();
  url.search = new URLSearchParams({ ids: station, format: 'json', hours: '25', date: end.slice(0, 19) + 'Z' }).toString();
  return url.href;
}

/**
 * Stations report at :53, :50, :00 or whenever the weather changes. Keep the
 * report nearest to each hour, and leave the hour out if none is close.
 */
export function parseObservations(data: unknown, day: number): Observation[] {
  const nearest = new Map<number, { distance: number; temperature: number }>();
  for (const entry of list(data, 'metar')) {
    const report = object(entry, 'metar');
    const temperature = optionalNumber(report.temp);
    if (temperature === null) continue;
    const time = number(report.obsTime, 'metar.obsTime');
    const hour = Math.round(time / HOUR);
    const distance = Math.abs(time - hour * HOUR);
    if (distance > TOLERANCE || Math.floor(hour / 24) !== day) continue;
    const best = nearest.get(hour);
    if (!best || distance < best.distance) nearest.set(hour, { distance, temperature });
  }
  return [...nearest].map(([hour, { temperature }]) => ({ hour, temperature })).sort((a, b) => a.hour - b.hour);
}

/** Open-Meteo keeps old model runs, so this returns what was forecast on each of the days before. */
export function forecastsUrl({ latitude, longitude }: Station, day: number): string {
  const url = new URL('https://previous-runs-api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: latitude.toString(),
    longitude: longitude.toString(),
    hourly: LEADS.map((lead) => `temperature_2m_previous_day${lead.toString()}`).join(),
    models: MODELS.join(),
    start_date: isoDay(day),
    end_date: isoDay(day),
    timezone: 'GMT',
  }).toString();
  return url.href;
}

export function parseForecasts(data: unknown): ForecastRow[] {
  const hourly = object(object(data, 'response').hourly, 'hourly');
  const hours = list(hourly.time, 'hourly.time').map((time) => {
    const parsed = Date.parse(`${text(time, 'hourly.time')}Z`) / 1000 / HOUR;
    return number(Number.isInteger(parsed) ? parsed : null, 'hourly.time');
  });
  return MODELS.flatMap((model) => {
    const columns = LEADS.map((lead) => {
      const field = `temperature_2m_previous_day${lead.toString()}_${model}`;
      return list(hourly[field], field);
    });
    return hours.map((hour, i) => ({ hour, model, leads: columns.map((column) => optionalNumber(column[i])) }));
  });
}
