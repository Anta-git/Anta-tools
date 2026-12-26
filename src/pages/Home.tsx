import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';
import Board from '../features/board/Board';
import { site, sourceUrl } from '../site';

export default function Home() {
  usePageTitle();

  return (
    <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8 sm:pt-10">
      <h1 className="text-3xl sm:text-4xl">{site.handle}</h1>
      <p className="mt-2 text-lg text-muted">Software engineer. Games, music and art the rest of the time.</p>

      <section aria-labelledby="forecast" className="mt-12">
        <h2 id="forecast" className="text-2xl">
          <Link to="/forecast" className="link">Forecast</Link>
        </h2>
        <p className="mb-6 mt-3 max-w-[68ch]">
          A weather API on Cloudflare Workers. Opening this page sent it eight requests. HIT means the answer was
          cached at the edge, MISS means it had to go ask <a href="https://open-meteo.com/" className="link">Open-Meteo</a>.
          If they’re down, you get the last good copy.{' '}
          <a href={sourceUrl('worker')} className="link">Source</a>
        </p>
        <Board />
      </section>

      <p className="mt-10">
        There’s smaller stuff under <Link to="/projects" className="link">Projects</Link>.
      </p>
    </div>
  );
}
