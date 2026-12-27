/** What's on a canvas, and the few ways it can change. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Stroke {
  id: string;
  kind: 'stroke';
  /** `#rrggbb`. An eraser stroke rubs out ink instead of adding it. */
  colour: string;
  erase: boolean;
  width: number;
  /** x, y, x, y… */
  points: number[];
}

export interface Picture extends Box {
  id: string;
  kind: 'picture';
  /** Id of the uploaded file. */
  file: string;
}

export type Item = Stroke | Picture;

/** In the order they were added, which is the order they're drawn in. */
export type Items = Map<string, Item>;

export type Change =
  | { do: 'add'; item: Item }
  /** Puts back a copy that someone kept. Anything that's already here stays as it is. */
  | { do: 'bring'; items: Item[] }
  | { do: 'place'; id: string; box: Box }
  | { do: 'remove'; id: string };

const add = (items: Items, item: Item) => {
  if (!items.has(item.id)) items.set(item.id, item);
};

export function apply(items: Items, change: Change): void {
  switch (change.do) {
    case 'add':
      add(items, change.item);
      return;
    case 'bring':
      for (const item of change.items) add(items, item);
      return;
    case 'place': {
      const item = items.get(change.id);
      if (item?.kind === 'picture') items.set(item.id, { ...item, ...change.box });
      return;
    }
    case 'remove':
      items.delete(change.id);
  }
}

/** The change that would undo this one, worked out before it's applied. Null if there isn't one. */
export function inverse(items: Items, change: Change): Change | null {
  switch (change.do) {
    case 'add':
      return { do: 'remove', id: change.item.id };
    case 'bring':
      return null;
    case 'place': {
      const item = items.get(change.id);
      return item?.kind === 'picture' ? { do: 'place', id: item.id, box: boxOf(item) } : null;
    }
    case 'remove': {
      const item = items.get(change.id);
      return item ? { do: 'add', item } : null;
    }
  }
}

export const boxOf = ({ x, y, width, height }: Box): Box => ({ x, y, width, height });
