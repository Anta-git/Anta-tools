/** What the scorecard endpoints return. Temperatures and errors are in °C. */

/**
 * Days between making a forecast and the hour it is for. It stops at six because
 * Open-Meteo has no older ICON forecasts, and all three models have to be compared.
 */
export const LEADS = [1, 2, 3, 4, 5, 6] as const;

export const MODELS = ['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless'] as const;
export type Model = (typeof MODELS)[number];

/** "Repeat" guesses that the weather will be what it was when the forecast was made. */
export type Forecaster = Model | 'repeat';
export const FORECASTERS: readonly Forecaster[] = [...MODELS, 'repeat'];

export interface Score {
  forecaster: Forecaster;
  /** Mean absolute error. */
  error: number;
  /** Mean signed error: above zero means it forecasts too warm. */
  bias: number;
  /**
   * How much worse it did than the best forecaster at this lead, comparing the
   * same days, with a 95% margin. Null for the best one, or with too few days.
   */
  behind: { by: number; margin: number } | null;
}

export interface Scorecard {
  /** First and last UTC day scored, as "2026-01-31". */
  from: string;
  to: string;
  leads: { lead: number; hours: number; scores: Score[] }[];
  stations: { id: string; errors: { lead: number; forecaster: Forecaster; error: number }[] }[];
  /** Station-days collected, still to do, and given up on. */
  jobs: { done: number; pending: number; lost: number };
  updatedAt: string;
}

/** The last few days at one station: what was forecast and what happened. */
export interface StationHistory {
  id: string;
  hours: {
    /** Start of the hour in UTC, as "2026-01-31T14:00Z". */
    time: string;
    observed: number | null;
    /** By model, then by lead: forecasts[model][0] was made a day ahead. */
    forecasts: Partial<Record<Model, (number | null)[]>>;
  }[];
}

export interface Station {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

/** Airports that report every hour, picked to cover different climates. */
export const STATIONS: readonly Station[] = [
  { id: 'KMCI', name: 'Kansas City', latitude: 39.2976, longitude: -94.7139 },
  { id: 'KJFK', name: 'New York', latitude: 40.6398, longitude: -73.7789 },
  { id: 'KDEN', name: 'Denver', latitude: 39.8617, longitude: -104.6732 },
  { id: 'KSEA', name: 'Seattle', latitude: 47.4447, longitude: -122.3144 },
  { id: 'KPHX', name: 'Phoenix', latitude: 33.4278, longitude: -112.0037 },
  { id: 'KMIA', name: 'Miami', latitude: 25.7932, longitude: -80.2906 },
  { id: 'PANC', name: 'Anchorage', latitude: 61.1744, longitude: -149.9964 },
  { id: 'CYYZ', name: 'Toronto', latitude: 43.6772, longitude: -79.6306 },
  { id: 'SBGR', name: 'São Paulo', latitude: -23.4356, longitude: -46.4731 },
  { id: 'EGLL', name: 'London', latitude: 51.4706, longitude: -0.4619 },
  { id: 'LEMD', name: 'Madrid', latitude: 40.4719, longitude: -3.5626 },
  { id: 'HECA', name: 'Cairo', latitude: 30.1219, longitude: 31.4056 },
  { id: 'FAOR', name: 'Johannesburg', latitude: -26.1392, longitude: 28.246 },
  { id: 'VIDP', name: 'Delhi', latitude: 28.5665, longitude: 77.1031 },
  { id: 'RJTT', name: 'Tokyo', latitude: 35.5523, longitude: 139.7797 },
  { id: 'YSSY', name: 'Sydney', latitude: -33.9461, longitude: 151.1772 },
];
