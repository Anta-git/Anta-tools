/** A trimmed Open-Meteo response for tests. */
export const openMeteoForecast = {
  current: {
    time: '2026-01-31T14:00',
    temperature_2m: 4.2,
    apparent_temperature: 1.1,
    relative_humidity_2m: 62,
    wind_speed_10m: 14.8,
    weather_code: 3,
  },
  hourly: {
    time: ['2026-01-31T14:00', '2026-01-31T15:00'],
    temperature_2m: [4.2, 4.6],
    precipitation_probability: [10, null],
  },
  daily: {
    time: ['2026-01-31'],
    weather_code: [61],
    temperature_2m_max: [5.3],
    temperature_2m_min: [-2.4],
    precipitation_probability_max: [35],
  },
};
