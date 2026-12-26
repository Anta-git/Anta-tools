import { useId } from 'react';
import { Link } from 'react-router-dom';
import { cities, useBoard, type City, type Row } from './useBoard';

const WIDTH = 480;
const HEIGHT = 44;
/** A calm day shouldn't look like a storm, so a row never zooms in further than this. */
const MIN_SPAN = 8;

const fahrenheit = (celsius: number) => `${Math.round(celsius * 1.8 + 32).toString()}°`;

/** "2026-01-31T14:05" to "2:05 PM". API times are already local to the city. */
const clock = (time: string) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(
    new Date(`${time}Z`),
  );

/** Each row has its own height scale, but colour means the same temperature in all of them. */
function Line({ temperatures }: { temperatures: number[] }) {
  const id = useId();
  const low = Math.min(...temperatures);
  const high = Math.max(...temperatures);
  const middle = (low + high) / 2;
  const span = Math.max(MIN_SPAN, high - low);
  const y = (t: number) => HEIGHT / 2 - ((t - middle) / span) * (HEIGHT - 6);
  const path = temperatures
    .map((t, i) => `${i === 0 ? 'M' : 'L'}${((i / (temperatures.length - 1)) * WIDTH).toFixed(1)} ${y(t).toFixed(1)}`)
    .join('');

  return (
    <svg viewBox={`0 0 ${WIDTH.toString()} ${HEIGHT.toString()}`} preserveAspectRatio="none" aria-hidden="true" className="block h-11 w-full">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y(-5)} y2={y(32)}>
          <stop offset="0" stopColor="var(--color-low)" />
          <stop offset="0.5" stopColor="var(--color-mid)" />
          <stop offset="1" stopColor="var(--color-high)" />
        </linearGradient>
      </defs>
      <path d={path} fill="none" stroke={`url(#${id})`} strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function CityRow({ city, row }: { city: City; row: Row }) {
  const done = row.status === 'done' ? row : null;
  const temperatures = done?.forecast.hourly.map((hour) => hour.temperature) ?? [];
  const query = new URLSearchParams({
    place: city.name,
    lat: city.latitude.toString(),
    lon: city.longitude.toString(),
  });

  return (
    <tr className="h-16 border-t border-line">
      <th scope="row" className="pr-3 text-left font-normal leading-tight">
        <Link to={`/forecast?${query.toString()}`} className="font-semibold hover:text-accent">{city.name}</Link>
        <span className="block text-sm text-muted">{done ? clock(done.forecast.current.time) : '\u00a0'}</span>
      </th>
      <td className="pr-4 text-right text-2xl font-semibold sm:pr-8 sm:text-3xl">
        {done && fahrenheit(done.forecast.current.temperature)}
      </td>
      <td>
        {done && <Line temperatures={temperatures} />}
        {row.status === 'failed' && <span className="text-muted">No answer from the weather service</span>}
      </td>
      <td className="hidden pl-6 text-right text-muted md:table-cell">
        {done && `${fahrenheit(Math.min(...temperatures))} to ${fahrenheit(Math.max(...temperatures))}`}
      </td>
      <td className="pl-3 text-right font-mono text-xs leading-tight sm:pl-6 sm:text-sm">
        {done && (
          <>
            <span className={done.via === 'HIT' ? 'text-mid' : ''}>{done.via}</span>
            <span className="block text-muted">{done.milliseconds} ms</span>
          </>
        )}
      </td>
    </tr>
  );
}

export default function Board() {
  const rows = useBoard();
  return (
    <table className="w-full table-fixed border-b border-line tabular-nums">
      <colgroup>
        <col className="w-28 sm:w-40" />
        <col className="w-16 sm:w-28" />
        <col />
        <col className="hidden w-36 md:table-column" />
        <col className="w-20 sm:w-28" />
      </colgroup>
      <thead className="text-sm text-muted">
        <tr className="h-9">
          <th scope="col" className="text-left font-normal">City</th>
          <th scope="col" className="pr-4 text-right font-normal sm:pr-8">Now</th>
          <th scope="col" className="text-left font-normal">48 hours</th>
          <th scope="col" className="hidden pl-6 text-right font-normal md:table-cell">Range</th>
          <th scope="col" className="text-right font-normal">API</th>
        </tr>
      </thead>
      <tbody>
        {cities.map((city, i) => <CityRow key={city.name} city={city} row={rows[i]} />)}
      </tbody>
    </table>
  );
}
