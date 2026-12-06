import { Suspense, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from './Header';
import { Footer } from './Footer';
import { Toaster } from './Toaster';
import { PageSkeleton } from '../components/PageSkeleton';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { holdNetwork } from '../../images/webImages';

export function Layout() {
  const loc = useLocation();
  useEffect(() => {
    if (!loc.hash) window.scrollTo({ top: 0 });
  }, [loc.pathname]);
  // checkout pages make no network requests: hold back stock-photo lookups while one is open
  useEffect(() => holdNetwork(loc.pathname.startsWith('/checkout')), [loc.pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-3 pt-4 sm:px-4 sm:pt-6" tabIndex={-1}>
        <ErrorBoundary resetKey={loc.pathname}>
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <Toaster />
    </div>
  );
}
