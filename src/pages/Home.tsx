import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import SortWeave from '../components/SortWeave';
import { usePageTitle } from '../components/usePageTitle';
import { diffWords } from '../features/diff/textDiff';
import { algorithms } from '../features/sorting/algorithms';
import { makeInput } from '../features/sorting/inputs';
import { ramp } from '../features/sorting/ramp';
import { frameAt, recordTrace } from '../features/sorting/trace';
import { site, sourceUrl } from '../site';

const heapTrace = recordTrace(algorithms.heap.sort, makeInput('shuffled', 32, 7));
const midSort = frameAt(heapTrace, Math.floor(heapTrace.ops.length * 0.62)).values;

const [removedLine, addedLine] = diffWords(
  'const posts = await getPosts(id);',
  'const [user, posts] = await Promise.all([getUser(id), getPosts(id)]);',
);

function SortingPreview() {
  return (
    <div className="flex h-full items-end gap-1 px-6 pt-8 sm:px-10">
      {midSort.map((value, i) => (
        <div
          key={i}
          className="flex-1 rounded-t-[2px]"
          style={{ height: `${((value / 32) * 100).toString()}%`, background: ramp(value / 32) }}
        />
      ))}
    </div>
  );
}

function DiffPreview() {
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-5 font-mono text-[13px] leading-7 sm:px-8 sm:text-[15px]">
      <p className="bg-removed px-3 py-1">
        <span className="text-muted">- </span>
        {removedLine.map((s, i) => <span key={i} className={s.changed ? 'bg-removed-strong' : ''}>{s.text}</span>)}
      </p>
      <p className="bg-added px-3 py-1">
        <span className="text-muted">+ </span>
        {addedLine.map((s, i) => <span key={i} className={s.changed ? 'bg-added-strong' : ''}>{s.text}</span>)}
      </p>
    </div>
  );
}

function ForecastPreview() {
  const steps = [
    ['Browser', 'asks for a place'],
    ['Worker', 'checks the request'],
    ['Edge cache', 'answers if under 10 minutes old'],
    ['Open-Meteo', 'asked only when needed'],
  ];
  return (
    <ol className="flex h-full flex-col justify-center px-8 py-6 sm:px-12">
      {steps.map(([name, role], i) => (
        <li key={name} className="relative flex items-baseline gap-4 pb-5 last:pb-0">
          {i < steps.length - 1 && <span className="absolute bottom-[-0.5rem] left-[5px] top-3 w-0.5 bg-line" />}
          <span className="relative size-3 shrink-0 rounded-full" style={{ background: ramp(i / 3) }} />
          <span>
            <span className="font-semibold">{name}</span> <span className="text-muted">{role}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

interface Project {
  to: string;
  title: string;
  description: string;
  shows: string;
  source: string;
  preview: ReactNode;
}

const projects: Project[] = [
  {
    to: '/sorting',
    title: 'Sorting',
    description:
      'Five sorting algorithms you can play, pause and step through in either direction, with a count of the work each one does on the same data.',
    shows: 'Generators, checkpointed replay, custom React hooks, Web Audio',
    source: 'src/features/sorting',
    preview: <SortingPreview />,
  },
  {
    to: '/diff',
    title: 'Text diff',
    description:
      'Compares two texts line by line and word by word, and exports a patch that Git can apply. The algorithm is written from the original paper, with no diff library.',
    shows: 'Algorithms, property-based testing, unified patch format',
    source: 'src/features/diff',
    preview: <DiffPreview />,
  },
  {
    to: '/forecast',
    title: 'Forecast',
    description:
      'A week of weather for any place. The page is backed by its own API, which validates, caches and keeps answering when the weather service doesn’t.',
    shows: 'Cloudflare Workers, API design, caching, failure handling, SVG charts',
    source: 'worker',
    preview: <ForecastPreview />,
  },
];

export default function Home() {
  usePageTitle();

  return (
    <>
      <section className="mx-auto max-w-6xl px-5 pb-10 pt-10 sm:px-8 sm:pb-14 sm:pt-20">
        <h1 className="max-w-[18ch] text-5xl sm:text-7xl">
          I’m {site.handle}. I build software for the web.
        </h1>
        <p className="mt-6 max-w-[56ch] text-lg text-muted sm:text-xl">
          Here are three working projects. Each comes with its source, its tests and notes on the decisions behind it.
        </p>
      </section>

      <SortWeave />

      <section id="projects" aria-labelledby="projects-title" className="mx-auto max-w-6xl px-5 pt-24 sm:px-8">
        <h2 id="projects-title" className="text-3xl sm:text-4xl">Projects</h2>
        <div className="mt-8 space-y-14">
          {projects.map(({ to, title, description, shows, source, preview }) => (
            <article key={to} className="grid items-center gap-x-12 gap-y-6 border-t border-line pt-8 md:grid-cols-2">
              <div aria-hidden="true" className="panel h-64 overflow-hidden md:order-last">{preview}</div>
              <div>
                <h3 className="text-2xl sm:text-3xl">{title}</h3>
                <p className="mt-3 max-w-[52ch] text-lg">{description}</p>
                <p className="mt-3 max-w-[52ch] text-muted">{shows}</p>
                <div className="mt-6 flex flex-wrap items-center gap-5">
                  <Link to={to} className="button button-primary">Open {title.toLowerCase()}</Link>
                  <a href={sourceUrl(source)} className="link">
                    Source<span className="sr-only"> for {title}</span>
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="about" aria-labelledby="about-title" className="mx-auto max-w-6xl px-5 pt-24 sm:px-8">
        <div className="grid gap-x-12 gap-y-6 border-t border-line pt-8 md:grid-cols-2">
          <h2 id="about-title" className="text-3xl sm:text-4xl">About</h2>
          <div className="max-w-[60ch] space-y-4 text-lg">
            <p>
              I’m a software developer who likes small, self-contained projects, the kind you can try in a
              browser and then read the code for.
            </p>
            <p>
              This site is one of them. It’s written in TypeScript with React and Tailwind CSS, and runs on
              Cloudflare Workers. Every change is type-checked, linted, tested and built by GitHub Actions.
            </p>
            <p>
              You can find me on <a href={site.github} className="link">GitHub</a>.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
