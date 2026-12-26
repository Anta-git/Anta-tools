import { useEffect, useRef, useState } from 'react';

/** Draw at the real pixel width, so text stays readable on a phone. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => { setWidth(entry.contentRect.width); });
    observer.observe(ref.current);
    return () => { observer.disconnect(); };
  }, []);
  return [ref, width] as const;
}

/** Round gridline values covering the data. */
export function ticks(values: number[]): number[] {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = [0.5, 1, 2, 5, 10, 20].find((s) => (max - min) / s <= 4) ?? 25;
  const first = Math.floor(min / step) * step;
  const last = Math.max(first + step, Math.ceil(max / step) * step);
  return Array.from({ length: (last - first) / step + 1 }, (_, i) => first + i * step);
}
