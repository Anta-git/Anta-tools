import { Link } from 'react-router-dom';
import { site } from '../site';

export default function Header() {
  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-5 py-6 sm:px-8">
      <Link to="/" className="text-lg font-semibold [font-stretch:112%] hover:text-accent">
        anta.tools
      </Link>
      <nav aria-label="Main" className="flex gap-6">
        <Link to="/#projects" className="hover:text-accent">Projects</Link>
        <Link to="/#about" className="hover:text-accent">About</Link>
        <a href={site.github} className="hover:text-accent">GitHub</a>
      </nav>
    </header>
  );
}
