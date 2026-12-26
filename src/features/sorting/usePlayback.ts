import { useEffect, useState } from 'react';

/** Moves a position from 0 to `length` at `rate` steps per second while playing. */
export function usePlayback(length: number, rate: number) {
  const [position, setPosition] = useState(0);
  const [requested, setRequested] = useState(false);
  const playing = requested && position < length;

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    let owed = 0;

    const tick = (now: number) => {
      // Carry the remainder so slow rates stay accurate at any refresh rate.
      owed += ((now - last) / 1000) * rate;
      last = now;
      const steps = Math.floor(owed);
      owed -= steps;
      if (steps > 0) setPosition((p) => Math.min(length, p + steps));
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [playing, rate, length]);

  return {
    position,
    playing,
    toggle: () => {
      if (!playing && position >= length) setPosition(0);
      setRequested(!playing);
    },
    seek: (next: number) => {
      setRequested(false);
      setPosition(Math.max(0, Math.min(length, next)));
    },
  };
}
