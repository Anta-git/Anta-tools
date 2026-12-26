import { useEffect, useState } from 'react';
import { forecastUrl, parseForecast, type Forecast } from '../../../shared/weather';

export interface City {
  name: string;
  latitude: number;
  longitude: number;
}

/** West to east, so local times run forward down the board. */
export const cities: City[] = [
  { name: 'Los Angeles', latitude: 34.05, longitude: -118.24 },
  { name: 'Kansas City', latitude: 39.1, longitude: -94.58 },
  { name: 'New York', latitude: 40.71, longitude: -74.01 },
  { name: 'London', latitude: 51.51, longitude: -0.13 },
  { name: 'Lagos', latitude: 6.45, longitude: 3.39 },
  { name: 'Mumbai', latitude: 19.08, longitude: 72.88 },
  { name: 'Tokyo', latitude: 35.68, longitude: 139.69 },
  { name: 'Sydney', latitude: -33.87, longitude: 151.21 },
];

export type Row =
  | { status: 'loading' }
  | { status: 'failed' }
  | {
      status: 'done';
      forecast: Forecast;
      /** X-Cache from the API, or DIRECT if the browser had to ask Open-Meteo itself. */
      via: string;
      milliseconds: number;
    };

async function loadCity(city: City, signal: AbortSignal): Promise<Row> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);

  const response = await fetch(
    `/api/forecast?lat=${city.latitude.toString()}&lon=${city.longitude.toString()}`,
    { signal },
  );
  if (response.ok) {
    const forecast = (await response.json()) as Forecast;
    return { status: 'done', forecast, via: response.headers.get('X-Cache') ?? 'OK', milliseconds: elapsed() };
  }

  const direct = await fetch(forecastUrl(city), { signal });
  if (!direct.ok) return { status: 'failed' };
  const forecast = parseForecast(await direct.json());
  return { status: 'done', forecast, via: 'DIRECT', milliseconds: elapsed() };
}

/** One request per city. Rows fill in as answers arrive. */
export function useBoard(): Row[] {
  const [rows, setRows] = useState<Row[]>(() => cities.map(() => ({ status: 'loading' })));

  useEffect(() => {
    const controller = new AbortController();
    cities.forEach((city, i) => {
      const show = (row: Row) => {
        if (!controller.signal.aborted) setRows((current) => current.with(i, row));
      };
      loadCity(city, controller.signal).then(show, () => { show({ status: 'failed' }); });
    });
    return () => { controller.abort(); };
  }, []);

  return rows;
}
