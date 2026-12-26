import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';
import { site } from '../site';
import { directory } from './directory';

export default function Home() {
  usePageTitle();

  return (
    <div className="mx-auto flex max-w-4xl flex-col px-5 pt-12 sm:px-8 sm:pt-20">
      <h1 className="text-4xl sm:text-5xl">{site.handle}</h1>
      <ul className="mt-10 border-b border-line sm:mt-14">
        {directory.map(({ to, title, text }) => (
          <li key={to} className="border-t border-line">
            <Link
              to={to}
              className="group grid gap-x-8 gap-y-1 py-6 sm:grid-cols-[17rem_1fr] sm:items-baseline"
            >
              <span className="text-2xl font-semibold group-hover:text-accent">{title}</span>
              <span className="text-muted">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
      <a href={site.repo} className="mt-24 self-start text-sm text-muted hover:text-accent">GitHub</a>
    </div>
  );
}
