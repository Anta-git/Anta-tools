import type { ReactNode } from 'react';
import { usePageTitle } from './usePageTitle';

interface ProjectLayoutProps {
  title: string;
  summary: string;
  children: ReactNode;
}

export default function ProjectLayout({ title, summary, children }: ProjectLayoutProps) {
  usePageTitle(title);

  return (
    <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8 sm:pt-10">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      <p className="mb-8 mt-2 text-muted">{summary}</p>

      {children}
    </div>
  );
}
