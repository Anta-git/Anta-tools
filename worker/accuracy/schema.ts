/**
 * Hours and days are whole numbers counted from 1970 in UTC, so "the same hour
 * three days earlier" is `hour - 72` and needs no date functions.
 *
 * Every table is keyed by what its rows describe, which makes each write an
 * upsert: running a job twice leaves the same rows as running it once.
 */
const SCHEMA = [
  // due_at is both the retry time and the lease: claiming a job moves it into
  // the future, so a run that dies halfway gives the job back by itself.
  `CREATE TABLE IF NOT EXISTS jobs (
    station TEXT NOT NULL,
    day INTEGER NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'done', 'lost')),
    attempts INTEGER NOT NULL DEFAULT 0,
    due_at INTEGER NOT NULL,
    error TEXT,
    PRIMARY KEY (station, day)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS observations (
    station TEXT NOT NULL,
    hour INTEGER NOT NULL,
    temperature REAL NOT NULL,
    PRIMARY KEY (station, hour)
  ) WITHOUT ROWID`,
  // One column per lead rather than one row: D1's free plan counts rows written.
  `CREATE TABLE IF NOT EXISTS forecasts (
    station TEXT NOT NULL,
    hour INTEGER NOT NULL,
    model TEXT NOT NULL,
    d1 REAL, d2 REAL, d3 REAL, d4 REAL, d5 REAL, d6 REAL, d7 REAL,
    PRIMARY KEY (station, hour, model)
  ) WITHOUT ROWID`,
  // Sums, not averages, so days and stations can be added together correctly.
  `CREATE TABLE IF NOT EXISTS scores (
    day INTEGER NOT NULL,
    station TEXT NOT NULL,
    lead INTEGER NOT NULL,
    forecaster TEXT NOT NULL,
    hours INTEGER NOT NULL,
    error_sum REAL NOT NULL,
    absolute_sum REAL NOT NULL,
    PRIMARY KEY (day, station, lead, forecaster)
  ) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS reports (
    name TEXT PRIMARY KEY,
    body TEXT NOT NULL
  ) WITHOUT ROWID`,
];

/** Deploys only run `wrangler deploy`, so the collector creates its own tables. */
export async function createTables(db: D1Database): Promise<void> {
  await db.batch(SCHEMA.map((statement) => db.prepare(statement)));
}
