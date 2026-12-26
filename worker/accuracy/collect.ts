/** The scheduled run: plan jobs, do a few, and refresh the scorecard. */
import { LEADS, type Station } from '../../shared/accuracy';
import { claimJobs, finishJob, planJobs, retryJob, type Job } from './jobs';
import { writeScorecard } from './report';
import { createTables } from './schema';
import { scoreFrom } from './score';
import { forecastsUrl, observationsUrl, parseForecasts, parseObservations } from './sources';

export interface CollectorPlatform {
  db: D1Database;
  stations: readonly Station[];
  fetch: (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<Response>;
  /** Milliseconds, like Date.now. */
  now: () => number;
  random: () => number;
}

/** Small enough for the free plan's 10 ms of CPU and 50 queries per run. */
const JOBS_PER_RUN = 3;
const TIMEOUT_MS = 10_000;
/** Hourly rows are only needed for charts and rescoring. Scores are kept. */
const KEEP_HOURS = 60 * 24;

async function getJson(url: string, { fetch }: CollectorPlatform): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': 'forecast-scorecard/1.0' },
  });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status.toString()}`);
  if (response.status === 204) return []; // no reports for that day
  return response.json();
}

async function collect(job: Job, platform: CollectorPlatform): Promise<void> {
  const { db, stations } = platform;
  const station = stations.find(({ id }) => id === job.station);
  if (!station) throw new Error('Station is no longer on the list');

  const [reports, runs] = await Promise.all([
    getJson(observationsUrl(station.id, job.day), platform),
    getJson(forecastsUrl(station, job.day), platform),
  ]);
  const observations = parseObservations(reports, job.day);
  if (observations.length === 0) throw new Error('No temperature reports for this day');
  const forecasts = parseForecasts(runs);

  // A batch is a transaction: the rows, the scores and "done" land together or
  // not at all. Passing rows as one JSON value avoids D1's 100-parameter limit.
  const columns = LEADS.map((lead) => `d${lead.toString()}`);
  const keepFrom = job.day * 24 - KEEP_HOURS;
  await db.batch([
    db
      .prepare(
        `INSERT OR REPLACE INTO observations (station, hour, temperature)
         SELECT ?1, value ->> 0, value ->> 1 FROM json_each(?2)`,
      )
      .bind(station.id, JSON.stringify(observations.map((o) => [o.hour, o.temperature]))),
    db
      .prepare(
        `INSERT OR REPLACE INTO forecasts (station, hour, model, ${columns.join()})
         SELECT ?1, value ->> 0, value ->> 1, ${LEADS.map((lead) => `value ->> ${(lead + 1).toString()}`).join()}
         FROM json_each(?2)`,
      )
      .bind(station.id, JSON.stringify(forecasts.map((f) => [f.hour, f.model, ...f.leads]))),
    scoreFrom(db, station.id, job.day),
    db.prepare('DELETE FROM observations WHERE station = ?1 AND hour < ?2').bind(station.id, keepFrom),
    db.prepare('DELETE FROM forecasts WHERE station = ?1 AND hour < ?2').bind(station.id, keepFrom),
    finishJob(db, job),
  ]);
}

export async function runCollector(platform: CollectorPlatform): Promise<{ done: number; failed: number }> {
  const { db, stations } = platform;
  const seconds = () => Math.floor(platform.now() / 1000);

  await createTables(db);
  await planJobs(db, stations.map(({ id }) => id), seconds());

  const jobs = await claimJobs(db, JOBS_PER_RUN, seconds());
  let done = 0;
  for (const job of jobs) {
    try {
      await collect(job, platform);
      done += 1;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.error(JSON.stringify({ message: 'Job failed', ...job, reason }));
      await retryJob(db, job, reason, seconds(), platform.random());
    }
  }
  if (jobs.length > 0) await writeScorecard(db, seconds());
  return { done, failed: jobs.length - done };
}
