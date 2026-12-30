import { describe, expect, it } from 'vitest';
import { addressKey } from './address';

const keyFor = (address: string) =>
  addressKey(new Request('https://example.com', { headers: { 'CF-Connecting-IP': address } }));

describe('rate limit keys', () => {
  it('counts each IPv4 address by itself', () => {
    expect(keyFor('192.0.2.1')).toBe('192.0.2.1');
    expect(keyFor('::ffff:192.0.2.1')).toBe('::ffff:192.0.2.1');
  });

  it('counts an IPv6 network as one, however its addresses are written', () => {
    expect(keyFor('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
    expect(keyFor('2001:0db8:0001:0002::9')).toBe('2001:db8:1:2');
    expect(keyFor('2001:db8::1')).toBe('2001:db8:0:0');
    expect(keyFor('2001:db8::')).toBe('2001:db8:0:0');
    expect(keyFor('2001:db8:1:3::9')).not.toBe(keyFor('2001:db8:1:2::9'));
  });
});
