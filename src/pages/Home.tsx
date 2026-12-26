import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';
import Board from '../features/board/Board';
import { site, sourceUrl } from '../site';

const jobs = [
  {
    employer: 'Federal Reserve Bank of Kansas City',
    role: 'Software Engineer',
    dates: 'Apr 2022 to May 2023',
    text: 'Built internal tools and web pages with React, Java and SQL.',
  },
  {
    employer: 'Cerner',
    role: 'Software Engineer',
    dates: 'Mar 2020 to Apr 2022',
    text: 'Built and released a Java and React microservice that validated millions of electronic health records coming in from the VA and helped standardize them for Cerner’s internal systems. Also helped manage my team’s CI/CD pipeline in Jenkins and GitHub.',
  },
  {
    employer: 'SS&C Technologies',
    role: 'Information Security Intern',
    dates: 'May to Aug 2019',
  },
];

export default function Home() {
  usePageTitle();

  return (
    <div className="mx-auto max-w-6xl px-5 pt-6 sm:px-8 sm:pt-10">
      <h1 className="text-3xl sm:text-4xl">{site.handle}</h1>
      <p className="mt-2 text-lg text-muted">Software engineer. Three years at Cerner and the Kansas City Fed.</p>

      <section aria-labelledby="work" className="mt-10">
        <h2 id="work" className="text-2xl">Work</h2>
        <ul className="mt-4">
          {jobs.map(({ employer, role, dates, text }) => (
            <li key={employer} className="grid gap-x-8 border-t border-line py-4 sm:grid-cols-[13rem_1fr]">
              <p className="text-muted">{dates}</p>
              <div>
                <h3 className="text-lg">{employer}</h3>
                <p className="text-muted">{role}</p>
                {text && <p className="mt-2 max-w-[68ch]">{text}</p>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="canvas" className="mt-12">
        <h2 id="canvas" className="text-2xl">
          <Link to="/canvas" className="link">Canvas</Link>
        </h2>
        <p className="mt-3 max-w-[68ch]">
          Draw with other people, live. Send someone the link.{' '}
          <a href={sourceUrl('src/features/canvas')} className="link">Source</a>
        </p>
      </section>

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
        There’s smaller stuff under <Link to="/projects" className="link">Projects</Link>. Outside of coding I’m mostly
        into games, music and art.
      </p>
    </div>
  );
}
