import type { ReactNode } from 'react';

/** Technical notes at the bottom of each project, closed until someone wants them. */
export default function HowItWorks({ children }: { children: ReactNode }) {
  return (
    <details className="mt-16 max-w-[68ch] text-sm text-muted">
      <summary className="w-fit hover:text-accent">How it works</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}
