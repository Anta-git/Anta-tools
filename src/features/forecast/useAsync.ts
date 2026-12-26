import { useEffect, useState } from 'react';

type Result<T> = { status: 'loading' } | { status: 'done'; value: T } | { status: 'failed' };

/**
 * Run `task` whenever `key` changes and return its latest result. The previous
 * request is cancelled, so a slow old answer can't replace a newer one.
 * A null key means there is nothing to load.
 */
export function useAsync<T>(key: string | null, task: (key: string, signal: AbortSignal) => Promise<T>, delay = 0) {
  const [settled, setSettled] = useState<{ key: string; attempt: number; result: Result<T> } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const finish = (result: Result<T>) => {
      if (!controller.signal.aborted) setSettled({ key, attempt, result });
    };
    const timer = setTimeout(() => {
      task(key, controller.signal).then(
        (value) => { finish({ status: 'done', value }); },
        () => { finish({ status: 'failed' }); },
      );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, task, delay, attempt]);

  // A result for another key is out of date, which means we're loading.
  const result: Result<T> =
    settled?.key === key && settled.attempt === attempt ? settled.result : { status: 'loading' };
  return { result, retry: () => { setAttempt((n) => n + 1); } };
}
