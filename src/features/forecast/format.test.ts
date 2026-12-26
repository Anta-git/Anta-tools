import { describe, expect, it } from 'vitest';
import { formatError, formatHour, formatTemperature, formatWeekday, formatWind } from './format';

describe('formatting', () => {
  it('converts units', () => {
    expect(formatTemperature(100, 'us')).toBe('212°');
    expect(formatTemperature(-0.2, 'metric')).toBe('0°');
    expect(formatError(1, 'us')).toBe('1.8°');
    expect(formatWind(16.09, 'us')).toBe('10 mph');
  });

  it("prints the place's local time whatever the browser's time zone", () => {
    expect(formatHour('2026-01-31T14:00')).toBe('2 PM');
    expect(formatWeekday('2026-01-31')).toBe('Sat');
  });
});
