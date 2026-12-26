import { NavLink } from 'react-router-dom';
import { site } from '../site';

const navLink = ({ isActive }: { isActive: boolean }) =>
  `hover:text-accent ${isActive ? 'underline decoration-accent decoration-2 underline-offset-8' : ''}`;

export default function Header() {
  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-5 sm:px-8">
      <NavLink to="/" className="font-semibold hover:text-accent">anta.tools</NavLink>
      <nav aria-label="Main" className="flex gap-4 sm:gap-7">
        <NavLink to="/canvas" className={navLink}>Canvas</NavLink>
        <NavLink to="/forecast" className={navLink}>Forecast</NavLink>
        <NavLink to="/projects" className={navLink}>Projects</NavLink>
        <a href={site.github} className="hover:text-accent">GitHub</a>
      </nav>
    </header>
  );
}
