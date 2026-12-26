export type Units = 'us' | 'metric';

export const toTemperature = (celsius: number, units: Units) =>
  units === 'us' ? celsius * 1.8 + 32 : celsius;

export const formatTemperature = (celsius: number, units: Units) =>
  // Adding 0 turns -0 into 0.
  `${(Math.round(toTemperature(celsius, units)) + 0).toString()}°`;

/** Differences scale but don't shift: 1 °C apart is 1.8 °F apart, not 33.8. */
export const toDifference = (celsius: number, units: Units) => (units === 'us' ? celsius * 1.8 : celsius);

export const formatError = (celsius: number, units: Units) => `${toDifference(celsius, units).toFixed(1)}°`;

export const formatWind = (kmh: number, units: Units) =>
  units === 'us' ? `${Math.round(kmh / 1.609344).toString()} mph` : `${Math.round(kmh).toString()} km/h`;

export const formatChance = (percent: number | null) => (percent === null ? 'n/a' : `${percent.toString()}%`);

/**
 * API times are local to the place and carry no offset. Reading and printing
 * them as UTC keeps the browser's own time zone out of it.
 */
function format(local: string, options: Intl.DateTimeFormatOptions) {
  const date = new Date(local.length === 10 ? `${local}T00:00Z` : `${local}Z`);
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(date);
}

export const formatHour = (time: string) => format(time, { hour: 'numeric' });
export const formatTime = (time: string) => format(time, { weekday: 'long', hour: 'numeric', minute: '2-digit' });
export const formatDay = (time: string) => format(time, { month: 'short', day: 'numeric' });
export const formatWeekday = (time: string) => format(time, { weekday: 'short' });

/** WMO weather interpretation codes, as listed in the Open-Meteo documentation. */
export function describeWeather(code: number): string {
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code <= 48) return 'Fog';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Showers';
  if (code <= 86) return 'Snow showers';
  return 'Thunderstorm';
}
