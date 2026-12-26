import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';

export default function NotFound() {
  usePageTitle('404');
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10 sm:px-8">
      <h1 className="text-3xl">404</h1>
      <p className="mt-2">Nothing here. <Link to="/" className="link">Back to the home page</Link></p>
    </div>
  );
}
