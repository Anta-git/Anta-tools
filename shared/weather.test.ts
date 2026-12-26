import { describe, expect, it } from 'vitest';
import { openMeteoForecast } from './fixtures';
import { parseCoordinates, parseForecast, parsePlaces } from './weather';

describe('parseForecast', () => {
  it('reshapes parallel arrays into rows', () => {
    const { hourly, daily } = parseForecast(openMeteoForecast);
    expect(hourly[1]).toEqual({ time: '2026-01-31T15:00', temperature: 4.6, rainChance: null });
    expect(daily).toEqual([{ date: '2026-01-31', code: 61, high: 5.3, low: -2.4, rainChance: 35 }]);
  });

  it('names the field that is missing', () => {
    const broken = { ...openMeteoForecast, current: { ...openMeteoForecast.current, temperature_2m: null } };
    expect(() => parseForecast(broken)).toThrow('current.temperature_2m');
  });
});

describe('parsePlaces', () => {
  it('allows places without a region', () => {
    const data = { results: [{ name: 'Singapore', latitude: 1.29, longitude: 103.85, country: 'Singapore' }] };
    expect(parsePlaces(data)[0]).toMatchObject({ name: 'Singapore', region: null });
  });
});

describe('parseCoordinates', () => {
  it('rounds to two decimals and rejects anything out of range', () => {
    expect(parseCoordinates(new URLSearchParams('lat=38.9517&lon=-92.334'))).toEqual({ latitude: 38.95, longitude: -92.33 });
    expect(parseCoordinates(new URLSearchParams('lat=38.9517&lon=abc'))).toBeNull();
    expect(parseCoordinates(new URLSearchParams('lat=0&lon=200'))).toBeNull();
  });
});
