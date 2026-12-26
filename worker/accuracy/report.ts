/**
 * The scorecard is worked out once, when new scores arrive, and stored as one
 * row. Visitors read that row, so traffic never causes a table scan.
 */
import {
  FORECASTERS,
  LEADS,
  type Forecaster,
  type Model,
  type Score,
  type Scorecard,
  type StationHistory,
} from '../../shared/accuracy';
import { DAY } from './jobs';

const REPORT_DAYS = 30;
const HISTORY_DAYS = 5;
/** Below this, a margin of error says more about luck than about the models. */
const MIN_DAYS = 7;

export interface DayTotal {
  day: number;
  lead: number;
  forecaster: Forecaster;
  hours: number;
  errorSum: number;
  absoluteSum: number;
}

const round = (value: number) => Math.round(value * 100) / 100;
const total = (values: number[]) => values.reduce((a, b) => a + b, 0);

/**
 * Average difference between two forecasters, day by day. Both face the same
 * weather, so pairing the days cancels out how hard each day was. Days are the
 * unit, because neighbouring hours are nearly copies of each other.
 */
export function compare(ours: Map<number, number>, best: Map<number, number>): Score['behind'] {
  const differences = [...ours].flatMap(([day, error]) => {
    const other = best.get(day);
    return other === undefined ? [] : [error - other];
  });
  const n = differences.length;
  if (n < MIN_DAYS) return null;
  const by = total(differences) / n;
  const variance = total(differences.map((d) => (d - by) ** 2)) / (n - 1);
  return { by: round(by), margin: round(criticalValue(n - 1) * Math.sqrt(variance / n)) };
}

/** Two-sided 95% point of Student's t, from its expansion around the normal. */
export function criticalValue(freedom: number): number {
  const z = 1.959964;
  return (
    z +
    (z ** 3 + z) / (4 * freedom) +
    (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * freedom ** 2) +
    (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * freedom ** 3)
  );
}

export function summarise(totals: DayTotal[]): Scorecard['leads'] {
  return LEADS.flatMap((lead) => {
    const rows = totals.filter((row) => row.lead === lead);
    if (rows.length === 0) return [];

    const entries = FORECASTERS.map((forecaster) => {
      const own = rows.filter((row) => row.forecaster === forecaster);
      const hours = total(own.map((row) => row.hours));
      return {
        forecaster,
        hours,
        error: total(own.map((row) => row.absoluteSum)) / hours,
        bias: total(own.map((row) => row.errorSum)) / hours,
        daily: new Map(own.map((row) => [row.day, row.absoluteSum / row.hours])),
      };
    });
    const best = entries.reduce((a, b) => (b.error < a.error ? b : a));
    return [{
      lead,
      hours: best.hours,
      scores: entries.map(({ forecaster, error, bias, daily }) => ({
        forecaster,
        error: round(error),
        bias: round(bias),
        behind: forecaster === best.forecaster ? null : compare(daily, best.daily),
      })),
    }];
  });
}

export async function writeScorecard(db: D1Database, now: number): Promise<void> {
  const since = Math.floor(now / DAY) - REPORT_DAYS;
  const [days, stations, jobs] = (await db.batch([
    db
      .prepare(
        `SELECT day, lead, forecaster, sum(hours) AS hours, sum(error_sum) AS errorSum, sum(absolute_sum) AS absoluteSum
         FROM scores WHERE day >= ?1 GROUP BY day, lead, forecaster`,
      )
      .bind(since),
    db
      .prepare(
        `SELECT station, lead, forecaster, sum(absolute_sum) / sum(hours) AS error
         FROM scores WHERE day >= ?1 GROUP BY station, lead, forecaster`,
      )
      .bind(since),
    db.prepare(`SELECT state, count(*) AS count FROM jobs WHERE day >= ?1 GROUP BY state`).bind(since),
  ])) as [
    D1Result<DayTotal>,
    D1Result<{ station: string; lead: number; forecaster: Forecaster; error: number }>,
    D1Result<{ state: keyof Scorecard['jobs']; count: number }>,
  ];
  if (days.results.length === 0) return;

  const byStation = new Map<string, Scorecard['stations'][number]>();
  for (const { station, lead, forecaster, error } of stations.results) {
    const entry = byStation.get(station) ?? { id: station, errors: [] };
    entry.errors.push({ lead, forecaster, error: round(error) });
    byStation.set(station, entry);
  }

  const scored = days.results.map((row) => row.day);
  const date = (day: number) => new Date(day * DAY * 1000).toISOString().slice(0, 10);
  const scorecard: Scorecard = {
    from: date(Math.min(...scored)),
    to: date(Math.max(...scored)),
    leads: summarise(days.results),
    stations: [...byStation.values()],
    jobs: { done: 0, pending: 0, lost: 0, ...Object.fromEntries(jobs.results.map((row) => [row.state, row.count])) },
    updatedAt: new Date(now * 1000).toISOString(),
  };
  await db
    .prepare(`INSERT OR REPLACE INTO reports (name, body) VALUES ('scorecard', ?1)`)
    .bind(JSON.stringify(scorecard))
    .run();
}

export async function readScorecard(db: D1Database): Promise<Scorecard | null> {
  const body = await db.prepare(`SELECT body FROM reports WHERE name = 'scorecard'`).first<string>('body');
  return body === null ? null : (JSON.parse(body) as Scorecard);
}

/** The latest days on record for one station, or null if there are none yet. */
export async function readHistory(db: D1Database, station: string): Promise<StationHistory | null> {
  type Row = { hour: number; observed: number | null; model: Model } & Record<`d${number}`, number | null>;
  const { results } = await db
    .prepare(
      `SELECT f.*, o.temperature AS observed
       FROM forecasts f LEFT JOIN observations o USING (station, hour)
       WHERE f.station = ?1 AND f.hour > (SELECT max(hour) FROM forecasts WHERE station = ?1) - ?2
       ORDER BY f.hour`,
    )
    .bind(station, HISTORY_DAYS * 24)
    .all<Row>();
  if (results.length === 0) return null;

  const hours = new Map<number, StationHistory['hours'][number]>();
  for (const row of results) {
    const entry = hours.get(row.hour) ?? {
      time: `${new Date(row.hour * 3_600_000).toISOString().slice(0, 16)}Z`,
      observed: row.observed,
      forecasts: {},
    };
    entry.forecasts[row.model] = LEADS.map((lead) => row[`d${lead.toString() as `${number}`}`]);
    hours.set(row.hour, entry);
  }
  return { id: station, hours: [...hours.values()] };
}
