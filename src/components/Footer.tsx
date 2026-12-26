import { site } from '../site';

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-x-8 gap-y-2 px-5 py-8 text-muted sm:px-8">
        <p>Built by {site.handle}</p>
        <a href={site.repo} className="link">Source code for this site</a>
      </div>
    </footer>
  );
}
