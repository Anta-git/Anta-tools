/** These run against a real local D1, because most of the logic is SQL. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';
import { LEADS, MODELS, STATIONS as ALL_STATIONS, type Model } from '../../shared/accuracy';
import { handleRequest } from '../api';
import { runCollector, type CollectorPlatform } from './collect';
import { BACKFILL_DAYS, claimJobs, DAY, planJobs, retryDelay } from './jobs';
import { compare, criticalValue, readScorecard, summarise, type DayTotal } from './report';
import { createTables } from './schema';
import { parseForecasts, parseObservations } from './sources';

const STATIONS = ALL_STATIONS.slice(0, 2);
const TODAY = 20_600; // days since 1970
const NOON = TODAY * DAY + DAY / 2;

let proxy: PlatformProxy<{ DB: D1Database }>;
let db: D1Database;

beforeAll(async () => {
  proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  db = proxy.env.DB;
}, 30_000);
afterAll(() => proxy.dispose());
beforeEach(async () => {
  const tables = ['jobs', 'observations', 'forecasts', 'scores', 'reports'];
  await db.batch(tables.map((table) => db.prepare(`DROP TABLE IF EXISTS ${table}`)));
  await createTables(db);
});

/** The thermometer reads the day of the month's parity, so "repeat" has something to get wrong. */
const actual = (hour: number) => (Math.floor(hour / 24) % 2 === 0 ? 10 : 12);
/** Each model is off by a fixed amount, growing with lead. */
const OFFSETS: Record<Model, number> = { ecmwf_ifs025: 0.1, gfs_seamless: 0.3, icon_seamless: -0.2 };

function respond(url: string): Response {
  const { hostname, searchParams } = new URL(url);
  if (hostname === 'aviationweather.gov') {
    const end = Date.parse(searchParams.get('date') ?? '') / 1000;
    const midnight = Math.floor(end / DAY) * DAY - DAY;
    return Response.json(
      Array.from({ length: 24 }, (_, i) => ({
        obsTime: midnight + i * 3600 - 7 * 60,
        temp: actual(midnight / 3600 + i),
      })),
    );
  }
  const start = Date.parse(searchParams.get('start_date') ?? '') / 3_600_000;
  const hours = Array.from({ length: 24 }, (_, i) => start + i);
  const columns = MODELS.flatMap((model) =>
    LEADS.map((lead) => [
      `temperature_2m_previous_day${lead.toString()}_${model}`,
      hours.map((hour) => actual(hour) + OFFSETS[model] * lead),
    ] as const),
  );
  return Response.json({
    hourly: {
      time: hours.map((hour) => new Date(hour * 3_600_000).toISOString().slice(0, 16)),
      ...Object.fromEntries(columns),
    },
  });
}

function collector(handler: (url: string) => Response = respond) {
  let time = NOON;
  const platform: CollectorPlatform = {
    db,
    stations: STATIONS,
    fetch: vi.fn<CollectorPlatform['fetch']>((url) => Promise.resolve(handler(url))),
    now: () => time * 1000,
    random: () => 0,
  };
  return {
    platform,
    wait: (seconds: number) => { time += seconds; },
    async drain() {
      for (let run = 0; run < 200; run++) {
        const { done, failed } = await runCollector(platform);
        if (done + failed === 0) return;
      }
      throw new Error('The queue never emptied');
    },
  };
}

const rows = async (sql: string) => (await db.prepare(sql).all()).results;

describe('job queue', () => {
  it('plans every station and finished day once', async () => {
    await planJobs(db, ['KMCI', 'EGLL'], NOON);
    await planJobs(db, ['KMCI', 'EGLL'], NOON);
    expect(await rows('SELECT min(day) AS first, max(day) AS last, count(*) AS n FROM jobs')).toEqual([
      { first: TODAY - BACKFILL_DAYS, last: TODAY - 1, n: 2 * BACKFILL_DAYS },
    ]);
  });

  it('never hands the same job to two runs', async () => {
    await planJobs(db, ['KMCI'], NOON);
    const claims = await Promise.all([1, 2, 3].map(() => claimJobs(db, 4, NOON)));
    const days = claims.flat().map((job) => job.day);
    expect(days).toHaveLength(12);
    expect(new Set(days).size).toBe(12);
  });

  it('gives a job back when the run holding it dies', async () => {
    await planJobs(db, ['KMCI'], NOON);
    const [job] = await claimJobs(db, 1, NOON);
    const soon = await claimJobs(db, 100, NOON + 60);
    expect(soon.map((j) => j.day)).not.toContain(job.day);
    const later = await claimJobs(db, 100, NOON + 3600);
    expect(later).toContainEqual({ ...job, attempts: 2 });
  });

  it('gives up on a day once its reports are no longer available', async () => {
    await planJobs(db, ['KMCI'], NOON);
    await planJobs(db, ['KMCI'], NOON + DAY);
    expect(await rows("SELECT day FROM jobs WHERE state = 'lost'")).toEqual([{ day: TODAY - BACKFILL_DAYS }]);
  });

  it('waits longer after each failure, up to a limit', () => {
    expect([1, 2, 3].map((n) => retryDelay(n, 0))).toEqual([300, 600, 1200]);
    expect(retryDelay(30, 0)).toBe(6 * 3600);
    expect(retryDelay(1, 1)).toBe(375);
  });
});

// Each backfill is hundreds of real queries, which takes seconds on a busy machine.
describe('collector', { timeout: 30_000 }, () => {
  it('backfills two weeks and scores them correctly', async () => {
    await collector().drain();
    const scorecard = await readScorecard(db);
    expect(scorecard?.jobs).toEqual({ done: STATIONS.length * BACKFILL_DAYS, pending: 0, lost: 0 });
    expect(scorecard?.stations).toHaveLength(STATIONS.length);

    const [dayOne, dayTwo] = scorecard?.leads ?? [];
    expect(dayOne.scores).toMatchObject([
      { forecaster: 'ecmwf_ifs025', error: 0.1, bias: 0.1, behind: null },
      { forecaster: 'gfs_seamless', error: 0.3, bias: 0.3, behind: { by: 0.2, margin: 0 } },
      { forecaster: 'icon_seamless', error: 0.2, bias: -0.2 },
      { forecaster: 'repeat', error: 2 }, // yesterday always differs by two degrees
    ]);
    expect(dayTwo.scores[3]).toMatchObject({ forecaster: 'repeat', error: 0 });
    // The first scoreable day needs an observation from `lead` days before it.
    expect(scorecard?.leads.map((l) => l.hours / 24 / STATIONS.length)).toEqual([13, 12, 11, 10, 9, 8]);
  });

  it('gets the same scores when a day fails first and is collected last', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await collector().drain();
    const expected = await rows('SELECT * FROM scores');
    await db.batch(['jobs', 'observations', 'forecasts', 'scores'].map((t) => db.prepare(`DELETE FROM ${t}`)));

    let broken = true;
    const flaky = collector((url) =>
      broken && url.includes('KMCI') ? new Response('', { status: 503 }) : respond(url),
    );
    await flaky.drain();
    expect(await rows("SELECT DISTINCT station, error FROM jobs WHERE state = 'pending'")).toEqual([
      { station: 'KMCI', error: 'aviationweather.gov answered 503' },
    ]);
    broken = false;
    flaky.wait(3600);
    await flaky.drain();
    expect(await rows('SELECT * FROM scores')).toEqual(expected);
  });

  it('leaves out hours that one model has no forecast for', async () => {
    const gap = collector((url) => {
      if (!url.includes('previous-runs')) return respond(url);
      const start = new URL(url).searchParams.get('start_date') ?? '';
      const time = [`${start}T00:00`, `${start}T01:00`];
      const columns = MODELS.flatMap((model) =>
        LEADS.map((lead) => [
          `temperature_2m_previous_day${lead.toString()}_${model}`,
          model === 'gfs_seamless' ? [null, 11] : [11, 11],
        ] as const),
      );
      return Response.json({ hourly: { time, ...Object.fromEntries(columns) } });
    });
    await gap.drain();
    expect(await rows('SELECT DISTINCT hours FROM scores')).toEqual([{ hours: 1 }]);
  });

  it('stays within the free plan: 50 queries and 50 requests a run', async () => {
    const { platform } = collector();
    // Every statement is prepared once and run once.
    const prepare = vi.spyOn(db, 'prepare');
    await runCollector(platform);
    expect(prepare.mock.calls.length).toBeLessThanOrEqual(50);
    expect(vi.mocked(platform.fetch).mock.calls.length).toBeLessThanOrEqual(50);
    prepare.mockRestore();
  });
});

describe('parsing', () => {
  const hour = TODAY * 24;
  it('keeps the report nearest each hour, whichever minute a station uses', () => {
    const at = (minutes: number, temp: number | null) => ({ obsTime: hour * 3600 + minutes * 60, temp });
    const reports = [at(-7, 5), at(12, 9), at(30, 99), at(50, 6), at(60, null), at(23 * 60 + 53, 99)];
    expect(parseObservations(reports, TODAY)).toEqual([
      { hour, temperature: 5 },
      { hour: hour + 1, temperature: 6 },
    ]);
  });

  it('names a missing forecast column', () => {
    expect(() => parseForecasts({ hourly: { time: [] } })).toThrow('temperature_2m_previous_day1_ecmwf_ifs025');
  });
});

describe('statistics', () => {
  it('matches the t table', () => {
    expect(criticalValue(6)).toBeCloseTo(2.447, 2);
    expect(criticalValue(29)).toBeCloseTo(2.045, 3);
  });

  it('compares forecasters on the days they share', () => {
    const days = (errors: number[]) => new Map(errors.map((error, day) => [day, error]));
    const best = days([1, 3, 1, 3, 1, 3, 1, 3]);
    // Always half a degree worse, however much the days themselves vary.
    expect(compare(days([1.5, 3.5, 1.5, 3.5, 1.5, 3.5, 1.5, 3.5]), best)).toEqual({ by: 0.5, margin: 0 });
    expect(compare(days([1, 2]), best)).toBeNull();
  });

  it('weights by hours, not by days', () => {
    const row = (day: number, hours: number, absoluteSum: number): DayTotal[] =>
      (['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless', 'repeat'] as const).map((forecaster) => ({
        day, lead: 1, forecaster, hours, absoluteSum, errorSum: 0,
      }));
    expect(summarise([...row(1, 30, 30), ...row(2, 10, 50)])[0].scores[0].error).toBe(2);
  });
});

describe('accuracy endpoints', { timeout: 30_000 }, () => {
  const get = (path: string) =>
    handleRequest(new Request(`https://example.com${path}`), {
      db,
      fetch: () => Promise.reject(new Error('unused')),
      cache: { match: () => Promise.resolve(undefined), put: () => Promise.resolve() },
      mayAsk: () => Promise.resolve(true),
      waitUntil: () => undefined,
      now: () => NOON * 1000,
    });

  it('says so when nothing has been collected, even before the first run', async () => {
    await db.batch(['forecasts', 'observations', 'reports'].map((t) => db.prepare(`DROP TABLE ${t}`)));
    expect((await get('/api/accuracy')).status).toBe(404);
    expect((await get('/api/accuracy/KMCI')).status).toBe(404);
    expect((await get('/api/accuracy/NOPE')).status).toBe(404);
  });

  it('serves the scorecard and the last five days of a station', async () => {
    await collector().drain();
    expect((await get('/api/accuracy')).status).toBe(200);
    const history: { hours: { time: string }[] } = await (await get('/api/accuracy/KMCI')).json();
    expect(history.hours).toHaveLength(5 * 24);
    expect(history.hours[0]).toEqual({
      time: '2026-05-22T00:00Z',
      observed: actual((TODAY - 5) * 24),
      forecasts: expect.objectContaining({ gfs_seamless: expect.any(Array) as unknown }) as unknown,
    });
  });
});
