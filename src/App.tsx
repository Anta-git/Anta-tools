import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Header from './components/Header';
import CanvasPage from './features/canvas/CanvasPage';
import DiffPage from './features/diff/DiffPage';
import ForecastPage from './features/forecast/ForecastPage';
import MediaManagerPage from './features/media-manager/MediaManagerPage';
import SortingPage from './features/sorting/SortingPage';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

/** The router keeps the old scroll position on navigation; browsers don't. */
function useScrollOnNavigate() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
}

export default function App() {
  useScrollOnNavigate();

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="button sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10"
      >
        Skip to content
      </a>
      <Header />
      <main id="main" className="flex-1 pb-12">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/media-manager" element={<MediaManagerPage />} />
          <Route path="/canvas" element={<CanvasPage />} />
          <Route path="/canvas/:name" element={<CanvasPage />} />
          <Route path="/sorting" element={<SortingPage />} />
          <Route path="/diff" element={<DiffPage />} />
          <Route path="/forecast" element={<ForecastPage />} />

          {/* Addresses from the previous versions of the site. */}
          <Route path="/projects" element={<Navigate to="/" replace />} />
          <Route path="/apps" element={<Navigate to="/" replace />} />
          <Route path="/apps/sorting" element={<Navigate to="/sorting" replace />} />
          <Route path="/apps/weather" element={<Navigate to="/forecast" replace />} />
          <Route path="/about" element={<Navigate to="/" replace />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </div>
  );
}
