import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';
import { sourceUrl } from '../site';

const projects = [
  {
    to: '/canvas',
    title: 'Canvas',
    text: 'Draw with other people, live. Send someone the link.',
    source: 'src/features/canvas',
  },
  {
    to: '/forecast',
    title: 'Forecast',
    text: 'Weather for any city, through a caching API on Cloudflare Workers.',
    source: 'worker',
  },
  {
    to: '/diff',
    title: 'Text diff',
    text: 'Compares two files and exports a Git patch. No diff library.',
    source: 'src/features/diff',
  },
  {
    to: '/sorting',
    title: 'Sorting',
    text: 'Sorting visualizer that also runs backwards.',
    source: 'src/features/sorting',
  },
];

export default function Projects() {
  usePageTitle('Projects');
  return (
    <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8 sm:pt-10">
      <h1 className="text-3xl sm:text-4xl">Projects</h1>
      <ul className="mt-8 border-b border-line">
        {projects.map(({ to, title, text, source }) => (
          <li
            key={to}
            className="grid gap-x-8 gap-y-1 border-t border-line py-4 sm:grid-cols-[10rem_1fr_auto] sm:items-baseline"
          >
            <Link to={to} className="link justify-self-start text-lg font-semibold">{title}</Link>
            <p>{text}</p>
            <a href={sourceUrl(source)} className="justify-self-start text-muted hover:text-accent">
              Source<span className="sr-only"> for {title}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
