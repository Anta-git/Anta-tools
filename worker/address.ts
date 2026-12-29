/**
 * Who a rate limit counts against. One IPv6 customer gets at least a /64, which
 * is more addresses than anyone could count, so those are counted as one.
 */
export function addressKey(request: Request): string {
  const address = request.headers.get('CF-Connecting-IP') ?? '';
  if (!address.includes(':') || address.includes('.')) return address;
  // "::" stands for as many zeros as it takes to make eight groups.
  const [start, after = []] = address.split('::').map((part) => (part ? part.split(':') : []));
  const zeros = Array<string>(Math.max(0, 8 - start.length - after.length)).fill('0');
  const groups = [...start, ...zeros, ...after];
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':');
}
