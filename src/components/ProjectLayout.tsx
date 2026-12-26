import type { ReactNode } from 'react';
import { sourceUrl } from '../site';
import { usePageTitle } from './usePageTitle';

interface ProjectLayoutProps {
  title: string;
  summary: string;
  /** Repository folder that holds this project's code. */
  source: string;
  children: ReactNode;
  notes: { heading: string; body: ReactNode }[];
}

/** Shared frame for a project page: the working tool first, then how it was built. */
export default function ProjectLayout({ title, summary, source, children, notes }: ProjectLayoutProps) {
  usePageTitle(title);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8 sm:px-8 sm:pt-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <div>
          <h1 className="text-4xl sm:text-5xl">{title}</h1>
          <p className="mt-3 max-w-[60ch] text-lg text-muted">{summary}</p>
        </div>
        <a href={sourceUrl(source)} className="link">Read the source</a>
      </div>

      {children}

      <section aria-labelledby="notes" className="mt-20">
        <h2 id="notes" className="text-2xl">How it was built</h2>
        <div className="mt-6 grid gap-x-12 gap-y-8 md:grid-cols-2">
          {notes.map(({ heading, body }) => (
            <div key={heading} className="border-t border-line pt-4">
              <h3 className="text-lg">{heading}</h3>
              <p className="mt-2 max-w-[62ch] text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
