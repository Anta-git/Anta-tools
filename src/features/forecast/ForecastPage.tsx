import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseCoordinates } from '../../../shared/weather';
import ProjectLayout from '../../components/ProjectLayout';
import { loadForecast } from './api';
import {
  describeWeather,
  formatChance,
  formatTemperature,
  formatTime,
  formatWeekday,
  formatWind,
  type Units,
} from './format';
import HourlyChart from './HourlyChart';
import PlaceSearch from './PlaceSearch';
import { useAsync } from './useAsync';

const DEFAULT_PLACE = { name: 'Kansas City', latitude: 39.1, longitude: -94.58 };

const notes = [
  {
    heading: 'An API between the page and the data',
    body: 'The page calls a small API on Cloudflare Workers, which checks the request, asks Open-Meteo and returns only the fields the page needs. Both sides share one set of TypeScript types, so changing the response breaks the build instead of the page.',
  },
  {
    heading: 'Caching',
    body: 'Coordinates are rounded to about a kilometre so nearby requests share a cached answer. A forecast counts as fresh for ten minutes and is kept for a day: if Open-Meteo is down, the older copy is better than an error.',
  },
  {
    heading: 'When things fail',
    body: 'Open-Meteo limits requests by IP address, and Workers share theirs. If the API is refused and has nothing cached, the page asks Open-Meteo itself. Typing a new search cancels the one before it, so a slow answer can’t overwrite a newer one.',
  },
  {
    heading: 'Tests',
    body: 'The API takes its clock, cache and network as arguments. The tests use that to cover expired caches, upstream failures, malformed data and invalid requests without touching the network.',
  },
];

/** Load by query string, so the address in the bar always reproduces the page. */
async function load(query: string, signal: AbortSignal) {
  const at = parseCoordinates(new URLSearchParams(query));
  if (!at) throw new Error('Invalid coordinates');
  return loadForecast(at, signal);
}

export default function ForecastPage() {
  const [params, setParams] = useSearchParams();
  const [units, setUnits] = useState<Units>('us');

  const linked = parseCoordinates(params);
  const place = linked ? { ...linked, name: params.get('place') ?? 'Selected place' } : DEFAULT_PLACE;
  const { result, retry } = useAsync(`lat=${place.latitude.toString()}&lon=${place.longitude.toString()}`, load);
  const forecast = result.status === 'done' ? result.value.data : null;

  return (
    <ProjectLayout
      title="Forecast"
      summary="A week of weather for any place, served by a small caching API that runs at the network edge."
      source="worker"
      notes={notes}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PlaceSearch
          onSelect={({ name, latitude, longitude }) => {
            setParams({ place: name, lat: latitude.toFixed(2), lon: longitude.toFixed(2) });
          }}
        />
        <div role="group" aria-label="Units" className="flex gap-2">
          <button type="button" className="button" aria-pressed={units === 'us'} onClick={() => { setUnits('us'); }}>
            °F, mph
          </button>
          <button type="button" className="button" aria-pressed={units === 'metric'} onClick={() => { setUnits('metric'); }}>
            °C, km/h
          </button>
        </div>
      </div>

      <section aria-label={`Weather in ${place.name}`} className="panel mt-6 min-h-[42rem] p-5 sm:p-8">
        <h2 className="text-2xl">{place.name}</h2>

        {result.status === 'loading' && <p role="status" className="mt-4 text-muted">Loading the forecast…</p>}

        {result.status === 'failed' && (
          <div role="alert" className="mt-4">
            <p>The forecast didn’t load. The weather service may be busy, or you may be offline.</p>
            <button type="button" onClick={retry} className="button mt-4">Try again</button>
          </div>
        )}

        {forecast && result.status === 'done' && (
          <>
            <p className="text-muted">{formatTime(forecast.current.time)}, local time</p>
            <div className="mt-4 flex flex-wrap items-end gap-x-10 gap-y-4">
              <p className="text-7xl font-semibold leading-none [font-stretch:112%]">
                {formatTemperature(forecast.current.temperature, units)}
              </p>
              <dl className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-4">
                {[
                  ['Now', describeWeather(forecast.current.code)],
                  ['Feels like', formatTemperature(forecast.current.feelsLike, units)],
                  ['Wind', formatWind(forecast.current.windSpeed, units)],
                  ['Humidity', `${forecast.current.humidity.toString()}%`],
                ].map(([term, value]) => (
                  <div key={term}>
                    <dt className="text-sm text-muted">{term}</dt>
                    <dd className="font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <h3 className="mb-3 mt-10 text-lg">Next 48 hours</h3>
            <HourlyChart hours={forecast.hourly} units={units} />

            <h3 className="mt-8 text-lg">This week</h3>
            <table className="mt-2 w-full tabular-nums">
              <thead className="border-b border-line text-sm text-muted">
                <tr>
                  <th scope="col" className="py-2 text-left font-medium">Day</th>
                  <th scope="col" className="py-2 text-left font-medium">Weather</th>
                  <th scope="col" className="py-2 text-right font-medium">Rain</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Low</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">High</th>
                </tr>
              </thead>
              <tbody>
                {forecast.daily.map((day) => (
                  <tr key={day.date} className="border-b border-line last:border-0">
                    <th scope="row" className="py-2.5 text-left font-semibold">{formatWeekday(day.date)}</th>
                    <td className="py-2.5">{describeWeather(day.code)}</td>
                    <td className="py-2.5 text-right">{formatChance(day.rainChance)}</td>
                    <td className="py-2.5 pl-3 text-right text-muted">{formatTemperature(day.low, units)}</td>
                    <td className="py-2.5 pl-3 text-right font-semibold">{formatTemperature(day.high, units)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="mt-6 text-sm text-muted">
              Loaded from {result.value.source}. Weather data by{' '}
              <a href="https://open-meteo.com/" className="link">Open-Meteo.com</a>.
            </p>
          </>
        )}
      </section>
    </ProjectLayout>
  );
}
