/**
 * A work queue in one table. A job is "collect this station for this UTC day".
 * Runs can overlap, die or fail without losing a job or counting one twice.
 */
export interface Job {
  station: string;
  day: number;
  attempts: number;
}

export const DAY = 24 * 60 * 60;

/** METARs stay available for 15 days. An older job can never succeed. */
export const BACKFILL_DAYS = 14;
/** Wait after midnight UTC for late reports to arrive. */
const SETTLE = 3 * 60 * 60;
const LEASE = 10 * 60;
const FIRST_RETRY = 5 * 60;
const LONGEST_RETRY = 6 * 60 * 60;

/** Add any missing jobs in the window, and give up on those that fell out of it. */
export async function planJobs(db: D1Database, stations: string[], now: number): Promise<void> {
  const last = Math.floor((now - SETTLE) / DAY) - 1;
  const first = Math.floor(now / DAY) - BACKFILL_DAYS;
  await db.batch([
    db
      .prepare(
        `WITH RECURSIVE days(day) AS (SELECT ?1 UNION ALL SELECT day + 1 FROM days WHERE day < ?2)
         INSERT OR IGNORE INTO jobs (station, day, due_at)
         SELECT value, day, ?3 FROM json_each(?4) CROSS JOIN days`,
      )
      .bind(first, last, now, JSON.stringify(stations)),
    db.prepare(`UPDATE jobs SET state = 'lost' WHERE state = 'pending' AND day < ?1`).bind(first),
  ]);
}

/** Take up to `limit` due jobs, oldest day first. One statement, so two runs can't take the same job. */
export async function claimJobs(db: D1Database, limit: number, now: number): Promise<Job[]> {
  const { results } = await db
    .prepare(
      `UPDATE jobs SET attempts = attempts + 1, due_at = ?1 + ?2
       WHERE (station, day) IN (
         SELECT station, day FROM jobs WHERE state = 'pending' AND due_at <= ?1
         ORDER BY day, station LIMIT ?3
       )
       RETURNING station, day, attempts`,
    )
    .bind(now, LEASE, limit)
    .all<Job>();
  return results;
}

export function finishJob(db: D1Database, { station, day }: Job): D1PreparedStatement {
  return db.prepare(`UPDATE jobs SET state = 'done', error = NULL WHERE station = ?1 AND day = ?2`).bind(station, day);
}

/** Doubles each time, with up to a quarter added so failed jobs spread out. */
export function retryDelay(attempts: number, random: number): number {
  const delay = Math.min(LONGEST_RETRY, FIRST_RETRY * 2 ** (attempts - 1));
  return Math.round(delay * (1 + random / 4));
}

export async function retryJob(db: D1Database, job: Job, error: string, now: number, random: number): Promise<void> {
  await db
    .prepare(`UPDATE jobs SET due_at = ?3, error = ?4 WHERE station = ?1 AND day = ?2 AND state = 'pending'`)
    .bind(job.station, job.day, now + retryDelay(job.attempts, random), error)
    .run();
}
