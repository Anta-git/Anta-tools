import { useState } from 'react';
import { FORECASTERS, LEADS, MODELS, STATIONS, type Forecaster, type Scorecard } from '../../../shared/accuracy';
import { loadHistory, loadScorecard } from './api';
import { formatDay, formatError, formatHour, formatWeekday, toDifference, toTemperature, type Units } from './format';
import LineChart from './LineChart';
import { useAsync } from './useAsync';

const NAMES: Record<Forecaster, string> = {
  ecmwf_ifs025: 'ECMWF (Europe)',
  gfs_seamless: 'GFS (US)',
  icon_seamless: 'ICON (Germany)',
  repeat: 'No change',
};
const SHORT: Record<Forecaster, string> = {
  ecmwf_ifs025: 'ECMWF',
  gfs_seamless: 'GFS',
  icon_seamless: 'ICON',
  repeat: 'No change',
};

// Checked for contrast and colour blindness against the panel in both themes.
const COLORS: Record<Forecaster, string> = {
  ecmwf_ifs025: 'light-dark(#2a78d6, #3987e5)',
  gfs_seamless: 'light-dark(#d9481c, #d95926)',
  icon_seamless: 'light-dark(#1baf7a, #199e70)',
  repeat: 'var(--color-muted)',
};

const days = (n: number) => (n === 1 ? '1 day' : `${n.toString()} days`);

/** One sentence on who is ahead, and whether the lead is more than luck. */
function verdict({ scores }: Scorecard['leads'][number], units: Units): string {
  const [best, second] = [...scores].sort((a, b) => a.error - b.error);
  const { behind } = second;
  const start = `Across all airports, ${SHORT[best.forecaster]} is closest, off by ${formatError(best.error, units)} on average.`;
  if (!behind) return start;
  const gap = `${SHORT[second.forecaster]} is ${formatError(behind.by, units)} worse, give or take ${formatError(behind.margin, units)}`;
  return `${start} ${gap}${behind.by > behind.margin ? '.' : ', so that lead could be luck.'}`;
}

function StationHistoryChart({ station, lead, units }: { station: string; lead: number; units: Units }) {
  const { result } = useAsync(`/api/accuracy/${station}`, loadHistory);
  if (result.status === 'loading') return <p role="status" className="min-h-80 text-muted">Loading…</p>;
  if (result.status === 'failed') return <p role="alert" className="min-h-80">This station didn’t load.</p>;
  if (!result.value) return <p className="min-h-80 text-muted">Nothing collected here yet.</p>;

  const { hours } = result.value;
  const convert = (value: number | null | undefined) => (value == null ? null : toTemperature(value, units));
  // Times are UTC. The formatters expect no offset.
  const times = hours.map(({ time }) => time.slice(0, -1));
  return (
    <LineChart
      label="Measured temperature and what each model had forecast"
      height={280}
      series={[
        { name: 'Measured', color: 'var(--color-ink)', values: hours.map((h) => convert(h.observed)) },
        ...MODELS.map((model) => ({
          name: SHORT[model],
          color: COLORS[model],
          values: hours.map((h) => convert(h.forecasts[model]?.[lead - 1])),
        })),
      ]}
      positions={times.map((time) => `${formatWeekday(time)} ${formatHour(time)} UTC`)}
      axis={(i) => (times[i].endsWith('T12:00') ? formatDay(times[i]) : null)}
      format={(value) => `${value.toFixed(1)}°`}
    />
  );
}

function Results({ scorecard, units }: { scorecard: Scorecard; units: Units }) {
  const [lead, setLead] = useState(1);
  const [station, setStation] = useState(STATIONS[0].id);
  const current = scorecard.leads.find((l) => l.lead === lead);
  const { jobs } = scorecard;

  return (
    <>
      <p className="text-muted">
        Average error by how far ahead the forecast was made. {formatDay(scorecard.from)} to {formatDay(scorecard.to)},{' '}
        {scorecard.stations.length} airports.
      </p>
      <div className="mt-6">
        <LineChart
          label="Average temperature error for forecasts made one to seven days ahead"
          height={300}
          fromZero
          dots
          series={FORECASTERS.map((forecaster) => ({
            name: NAMES[forecaster],
            color: COLORS[forecaster],
            dashed: forecaster === 'repeat',
            values: scorecard.leads.map(({ scores }) => {
              const score = scores.find((s) => s.forecaster === forecaster);
              return score ? toDifference(score.error, units) : null;
            }),
          }))}
          positions={scorecard.leads.map((l) => `${days(l.lead)} ahead`)}
          axis={(i, narrow) => (narrow ? scorecard.leads[i].lead.toString() : days(scorecard.leads[i].lead))}
          format={(value) => `${value.toFixed(1)}°`}
        />
      </div>
      <p className="mt-3 text-sm text-muted">
        “No change” isn’t a model. It guesses the temperature will be whatever it was when the forecast was made, which
        is the least a real forecast should beat.
      </p>

      <div className="mt-10 flex flex-wrap gap-4">
        <label>
          <span className="mb-1 block font-semibold">Forecast made</span>
          <select className="field" value={lead} onChange={(e) => { setLead(Number(e.target.value)); }}>
            {LEADS.map((n) => <option key={n} value={n}>{days(n)} ahead</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block font-semibold">Airport</span>
          <select className="field" value={station} onChange={(e) => { setStation(e.target.value); }}>
            {STATIONS.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>
      {current && <p className="mt-4 max-w-[65ch]">{verdict(current, units)}</p>}
      <div className="mt-6">
        <StationHistoryChart station={station} lead={lead} units={units} />
      </div>

      <details className="mt-8">
        <summary className="font-semibold">Average error at every airport, {days(lead)} ahead</summary>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full tabular-nums">
            <thead className="border-b border-line text-sm text-muted">
              <tr>
                <th scope="col" className="py-2 text-left font-medium">Airport</th>
                {FORECASTERS.map((f) => <th key={f} scope="col" className="py-2 pl-3 text-right font-medium">{SHORT[f]}</th>)}
              </tr>
            </thead>
            <tbody>
              {STATIONS.map(({ id, name }) => {
                const errors = scorecard.stations.find((s) => s.id === id)?.errors.filter((e) => e.lead === lead) ?? [];
                const best = Math.min(...errors.map((e) => e.error));
                return (
                  <tr key={id} className="border-b border-line last:border-0">
                    <th scope="row" className="py-2 text-left font-medium">{name}</th>
                    {FORECASTERS.map((f) => {
                      const error = errors.find((e) => e.forecaster === f)?.error;
                      return (
                        <td key={f} className={`py-2 pl-3 text-right ${error === best ? 'font-semibold' : 'text-muted'}`}>
                          {error === undefined ? 'n/a' : formatError(error, units)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>

      <p className="mt-6 max-w-[80ch] text-sm text-muted">
        {jobs.done.toLocaleString('en-US')} airport-days collected
        {jobs.pending > 0 && `, ${jobs.pending.toString()} still to do`}
        {jobs.lost > 0 && `, ${jobs.lost.toString()} missed for good`}. An hour only counts if all three models have a
        forecast for it, so none of them gains by skipping hard hours. Days in a row have similar weather, so the true
        margins are a little wider than shown.
      </p>
    </>
  );
}

/** Shown only once there are scores, so the forecast above never sits over an empty panel. */
export default function ScorecardSection({ units }: { units: Units }) {
  const { result } = useAsync('/api/accuracy', loadScorecard);
  if (result.status !== 'done' || !result.value) return null;
  return (
    <section aria-labelledby="scorecard" className="mt-16">
      <h2 id="scorecard" className="text-2xl">How wrong were the last forecasts?</h2>
      <p className="mb-6 mt-2 max-w-[68ch] text-muted">
        Every day the server looks up what three weather models said one to seven days earlier, and compares that with
        what thermometers at {STATIONS.length} airports measured. The old forecasts come from Open-Meteo and the
        measurements from <a href="https://aviationweather.gov/" className="link">aviationweather.gov</a>.
      </p>
      <div className="panel p-5 sm:p-8">
        <Results scorecard={result.value} units={units} />
      </div>
    </section>
  );
}
