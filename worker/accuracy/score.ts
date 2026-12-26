/** Compare forecasts with observations, in SQL so the rows never leave the database. */
import { FORECASTERS, LEADS } from '../../shared/accuracy';

const LEAD_COLUMN = `CASE lead ${LEADS.map((n) => `WHEN ${n.toString()} THEN d${n.toString()}`).join(' ')} END`;

/**
 * Score one station for a range of days. An hour only counts at a given lead
 * if every forecaster has a value for it; otherwise a model with gaps could
 * look better just by skipping the hard hours.
 */
const SCORE = `
  WITH leads(lead) AS (VALUES ${LEADS.map((n) => `(${n.toString()})`).join()}),
  errors AS (
    SELECT hour, lead, model AS forecaster, ${LEAD_COLUMN} - temperature AS error
    FROM forecasts JOIN observations USING (station, hour) CROSS JOIN leads
    WHERE station = ?1 AND hour >= ?2 * 24 AND hour < (?3 + 1) * 24
    UNION ALL
    SELECT now.hour, lead, 'repeat', earlier.temperature - now.temperature
    FROM observations now CROSS JOIN leads
    JOIN observations earlier ON earlier.station = now.station AND earlier.hour = now.hour - 24 * lead
    WHERE now.station = ?1 AND now.hour >= ?2 * 24 AND now.hour < (?3 + 1) * 24
  ),
  complete AS (
    SELECT hour, lead FROM errors WHERE error IS NOT NULL
    GROUP BY hour, lead HAVING count(*) = ${FORECASTERS.length.toString()}
  )
  INSERT OR REPLACE INTO scores (day, station, lead, forecaster, hours, error_sum, absolute_sum)
  SELECT hour / 24, ?1, lead, forecaster, count(*), sum(error), sum(abs(error))
  FROM errors JOIN complete USING (hour, lead)
  GROUP BY hour / 24, lead, forecaster`;

/**
 * New observations for a day are also what "repeat" would have guessed for the
 * week after it, so those days are scored again. Jobs can then finish in any order.
 */
export function scoreFrom(db: D1Database, station: string, day: number): D1PreparedStatement {
  return db.prepare(SCORE).bind(station, day, day + LEADS.length);
}
