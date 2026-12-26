import { useState } from 'react';
import { ticks, useWidth } from './chart';

const LEFT = 40;
const TOP = 12;
const BOTTOM = 30;

export interface Series {
  name: string;
  color: string;
  dashed?: boolean;
  /** One per x position. Null leaves a gap. */
  values: (number | null)[];
}

interface LineChartProps {
  label: string;
  series: Series[];
  /** Tooltip heading for each x position. */
  positions: string[];
  /** Axis text for a position, or null for none. */
  axis: (i: number, narrow: boolean) => string | null;
  format: (value: number) => string;
  height: number;
  /** Start the scale at zero, for sizes rather than temperatures. */
  fromZero?: boolean;
  /** Mark each value, when there are few enough to tell apart. */
  dots?: boolean;
}

/** Several lines on one scale, with a legend and a readout for each position. */
export default function LineChart({ label, series, positions, axis, format, height, fromZero, dots }: LineChartProps) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const values = series.flatMap((s) => s.values.filter((v) => v !== null));
  const gridlines = ticks(fromZero ? [0, ...values] : values);
  const low = gridlines[0];
  const high = gridlines[gridlines.length - 1];
  const plot = height - TOP - BOTTOM;

  const slot = (width - LEFT) / positions.length;
  const x = (i: number) => LEFT + slot * (i + 0.5);
  const y = (value: number) => TOP + (1 - (value - low) / (high - low)) * plot;
  const path = (line: Series) =>
    line.values
      .map((v, i) => (v === null ? '' : `${i === 0 || line.values[i - 1] === null ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`))
      .join('');

  const move = (to: number) => { setActive(Math.max(0, Math.min(positions.length - 1, to))); };

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {series.map(({ name, color, dashed }) => (
          <li key={name} className="flex items-center gap-2">
            <svg width={20} height={4} aria-hidden="true">
              <line x1={0} x2={20} y1={2} y2={2} style={{ stroke: color }} strokeWidth={2.5} strokeDasharray={dashed ? '4 3' : undefined} />
            </svg>
            {name}
          </li>
        ))}
      </ul>
      <div ref={ref} className="relative" style={{ height }}>
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${label}. Use the arrow keys to read each value.`}
            tabIndex={0}
            className="block touch-pan-y"
            onPointerMove={(e) => { move(Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / slot)); }}
            onPointerLeave={() => { setActive(null); }}
            onBlur={() => { setActive(null); }}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              move(active === null ? 0 : active + (e.key === 'ArrowRight' ? 1 : -1));
            }}
          >
            <g className="fill-muted text-[12px]">
              {gridlines.map((value) => (
                <g key={value}>
                  <line x1={LEFT} x2={width} y1={y(value)} y2={y(value)} className="stroke-line" />
                  <text x={LEFT - 8} y={y(value) + 4} textAnchor="end">{value}°</text>
                </g>
              ))}
              {positions.map((position, i) => (
                <text key={position} x={x(i)} y={height - 8} textAnchor="middle">{axis(i, width < 600)}</text>
              ))}
            </g>
            {active !== null && <line x1={x(active)} x2={x(active)} y1={TOP} y2={TOP + plot} className="stroke-muted" />}
            {series.map((line) => (
              <g key={line.name}>
                <path
                  d={path(line)}
                  fill="none"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeDasharray={line.dashed ? '6 4' : undefined}
                  style={{ stroke: line.color }}
                />
                {line.values.map((v, i) =>
                  v !== null && (dots === true || i === active) ? (
                    <circle key={i} cx={x(i)} cy={y(v)} r={4.5} strokeWidth={2} className="stroke-panel" style={{ fill: line.color }} />
                  ) : null,
                )}
              </g>
            ))}
          </svg>
        )}
        {active !== null && (
          <div
            role="status"
            className="panel pointer-events-none absolute top-0 w-52 px-3 py-2 text-sm"
            style={{ left: Math.max(0, Math.min(width - 208, x(active) + (x(active) > width / 2 ? -220 : 12))) }}
          >
            <p className="text-muted">{positions[active]}</p>
            {series.map(({ name, values: line }) => {
              const value = line[active];
              return (
                <p key={name} className="flex justify-between gap-3 tabular-nums">
                  {name} <span className="font-semibold">{value === null ? 'n/a' : format(value)}</span>
                </p>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
