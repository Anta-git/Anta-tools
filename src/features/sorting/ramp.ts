/** Colour for a value from 0 to 1 on the site's low / mid / high ramp. */
export function ramp(t: number): string {
  const [from, to, local] = t < 0.5 ? ['low', 'mid', t * 2] : ['mid', 'high', t * 2 - 1];
  return `color-mix(in oklab, var(--color-${from}), var(--color-${to}) ${(local * 100).toFixed(0)}%)`;
}
