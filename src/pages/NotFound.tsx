import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';

export default function NotFound() {
  usePageTitle('Page not found');
  return (
    <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
      <h1 className="text-4xl">There's no page at this address</h1>
      <p className="mt-4 text-lg text-muted">It may have moved when the site was rebuilt.</p>
      <Link to="/" className="link mt-8 inline-block">Go to the home page</Link>
    </div>
  );
}
