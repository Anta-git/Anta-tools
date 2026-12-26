import { Link, NavLink, useLocation } from 'react-router-dom';
import { directory } from '../pages/directory';

const navLink = ({ isActive }: { isActive: boolean }) =>
  `hover:text-accent ${isActive ? 'underline decoration-accent decoration-2 underline-offset-8' : ''}`;

/** The landing page is the menu, so the header only appears on the other pages. */
export default function Header() {
  const { pathname } = useLocation();
  if (pathname === '/') return null;

  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-5 py-5 sm:px-8">
      <Link to="/" className="font-semibold hover:text-accent">anta.tools</Link>
      <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-2 sm:gap-x-7">
        {directory.map(({ to, title }) => (
          <NavLink key={to} to={to} className={navLink}>{title}</NavLink>
        ))}
      </nav>
    </header>
  );
}
