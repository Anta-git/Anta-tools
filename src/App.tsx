import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Footer from './components/Footer';
import Header from './components/Header';
import DiffPage from './features/diff/DiffPage';
import ForecastPage from './features/forecast/ForecastPage';
import OverdubPage from './features/overdub/OverdubPage';
import SortingPage from './features/sorting/SortingPage';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

/** The router keeps the old scroll position on navigation; browsers don't. */
function useScrollOnNavigate() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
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
      <main id="main" className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/overdub" element={<OverdubPage />} />
          <Route path="/overdub/:room" element={<OverdubPage />} />
          <Route path="/sorting" element={<SortingPage />} />
          <Route path="/diff" element={<DiffPage />} />
          <Route path="/forecast" element={<ForecastPage />} />

          {/* Addresses from the previous version of the site. */}
          <Route path="/apps" element={<Navigate to="/#projects" replace />} />
          <Route path="/apps/sorting" element={<Navigate to="/sorting" replace />} />
          <Route path="/apps/weather" element={<Navigate to="/forecast" replace />} />
          <Route path="/about" element={<Navigate to="/#about" replace />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
