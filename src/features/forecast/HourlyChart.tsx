import { useEffect, useRef, useState } from 'react';
import type { Forecast } from '../../../shared/weather';
import { formatChance, formatHour, formatTemperature, formatWeekday, toTemperature, type Units } from './format';

const LEFT = 40;
const RIGHT = 12;
const TOP = 28;
const TEMPERATURE_HEIGHT = 170;
const RAIN_TOP = 246;
const RAIN_HEIGHT = 56;
const HEIGHT = 330;

/** Draw at the real pixel width, so text stays readable on a phone. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => { setWidth(entry.contentRect.width); });
    observer.observe(ref.current);
    return () => { observer.disconnect(); };
  }, []);
  return [ref, width] as const;
}

/** Round gridline values covering the data. */
function ticks(values: number[]): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = [2, 5, 10, 20].find((s) => (max - min) / s <= 4) ?? 25;
  const first = Math.floor(min / step) * step;
  const last = Math.max(first + step, Math.ceil(max / step) * step);
  return Array.from({ length: (last - first) / step + 1 }, (_, i) => first + i * step);
}

/** Temperature and chance of rain for the next two days, one plot above the other. */
export default function HourlyChart({ hours, units }: { hours: Forecast['hourly']; units: Units }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const temperatures = hours.map((h) => toTemperature(h.temperature, units));
  const gridlines = ticks(temperatures);
  const low = gridlines[0];
  const high = gridlines[gridlines.length - 1];

  const slot = (width - LEFT - RIGHT) / hours.length;
  const x = (i: number) => LEFT + slot * (i + 0.5);
  const y = (t: number) => TOP + (1 - (t - low) / (high - low)) * TEMPERATURE_HEIGHT;
  const line = temperatures.map((t, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(t).toFixed(1)}`).join('');

  const move = (step: number) => {
    setActive((i) => Math.max(0, Math.min(hours.length - 1, i === null ? 0 : i + step)));
  };
  const labelEvery = width < 600 ? 12 : 6;
  const hour = active === null ? null : hours[active];

  return (
    <div ref={ref} className="relative" style={{ height: HEIGHT }}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label="Hourly temperature and chance of rain for the next 48 hours. Use the arrow keys to read each hour."
          tabIndex={0}
          className="block touch-pan-y"
          onPointerMove={(e) => {
            const at = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / slot);
            setActive(Math.max(0, Math.min(hours.length - 1, at)));
          }}
          onPointerLeave={() => { setActive(null); }}
          onBlur={() => { setActive(null); }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            move(e.key === 'ArrowRight' ? 1 : -1);
          }}
        >
          <g className="fill-muted text-[12px]">
            <text x={0} y={12} className="fill-ink font-semibold">Temperature</text>
            <text x={0} y={RAIN_TOP - 14} className="fill-ink font-semibold">Chance of rain or snow</text>
            {gridlines.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className="stroke-line" />
                <text x={LEFT - 8} y={y(t) + 4} textAnchor="end">{t}°</text>
              </g>
            ))}
            {[0, 100].map((percent) => {
              const at = RAIN_TOP + (1 - percent / 100) * RAIN_HEIGHT;
              return (
                <g key={percent}>
                  <line x1={LEFT} x2={width - RIGHT} y1={at} y2={at} className="stroke-line" />
                  <text x={LEFT - 8} y={at + 4} textAnchor="end">{percent}%</text>
                </g>
              );
            })}
            {hours.map((h, i) => {
              const clock = Number(h.time.slice(11, 13));
              if (clock % labelEvery !== 0) return null;
              return (
                <text key={h.time} x={x(i)} y={HEIGHT - 8} textAnchor="middle">
                  {clock === 0 ? formatWeekday(h.time) : formatHour(h.time)}
                </text>
              );
            })}
          </g>

          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1={TOP} y2={RAIN_TOP + RAIN_HEIGHT} className="stroke-muted" />
          )}

          {hours.map((h, i) => {
            const height = ((h.rainChance ?? 0) / 100) * RAIN_HEIGHT;
            return (
              <rect
                key={h.time}
                x={x(i) - slot / 2 + 1}
                y={RAIN_TOP + RAIN_HEIGHT - height}
                width={Math.max(1, slot - 2)}
                height={height}
                rx={Math.min(2, height / 2)}
                className="fill-low"
              />
            );
          })}
          <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-high" />
          {active !== null && (
            <circle cx={x(active)} cy={y(temperatures[active])} r={5} strokeWidth={2} className="fill-high stroke-panel" />
          )}
        </svg>
      )}

      {hour && active !== null && (
        <div
          role="status"
          className="panel pointer-events-none absolute top-0 w-36 px-3 py-2 text-sm"
          style={{ left: Math.max(0, Math.min(width - 144, x(active) + (x(active) > width / 2 ? -156 : 12))) }}
        >
          <p className="text-muted">{formatWeekday(hour.time)} {formatHour(hour.time)}</p>
          <p className="font-semibold">{formatTemperature(hour.temperature, units)}</p>
          <p>{formatChance(hour.rainChance)} chance</p>
        </div>
      )}
    </div>
  );
}
