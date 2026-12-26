/** Checked reads from JSON that came from someone else's server. */

/** Thrown when a weather service answers with something we don't recognise. */
export class UnexpectedResponse extends Error {
  constructor(field: string) {
    super(`Unexpected weather data: ${field}`);
    this.name = 'UnexpectedResponse';
  }
}

type Fields = Record<string, unknown>;

export function object(value: unknown, field: string): Fields {
  if (typeof value !== 'object' || value === null) throw new UnexpectedResponse(field);
  return value as Fields;
}

export function number(value: unknown, field: string): number {
  if (typeof value !== 'number') throw new UnexpectedResponse(field);
  return value;
}

export function text(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new UnexpectedResponse(field);
  return value;
}

export function list(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) throw new UnexpectedResponse(field);
  return value;
}

export const optionalText = (value: unknown) => (typeof value === 'string' ? value : null);
export const optionalNumber = (value: unknown) => (typeof value === 'number' ? value : null);
