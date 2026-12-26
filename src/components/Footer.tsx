import { site } from '../site';

export default function Footer() {
  return (
    <footer className="mx-auto mt-20 w-full max-w-6xl px-5 pb-8 text-sm text-muted sm:px-8">
      <a href={site.repo} className="link">Source for this site</a>
    </footer>
  );
}
