import { lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { Layout } from './ui/layout/Layout';
import { useGame } from './store/game';
import { WelcomeModal } from './ui/components/WelcomeModal';
import { ShortcutsLayer } from './ui/components/ShortcutsLayer';

const Home = lazy(() => import('./ui/pages/Home'));
const SearchPage = lazy(() => import('./ui/pages/SearchPage'));
const ListingPage = lazy(() => import('./ui/pages/ListingPage'));
const ProfilePage = lazy(() => import('./ui/pages/ProfilePage'));
const CartPage = lazy(() => import('./ui/pages/CartPage'));
const CheckoutPage = lazy(() => import('./ui/pages/CheckoutPage'));
const PromotePage = lazy(() => import('./ui/pages/PromotePage'));
const BulkSellPage = lazy(() => import('./ui/pages/BulkSellPage'));
const OrderConfirmation = lazy(() => import('./ui/pages/OrderConfirmation'));
const MyBotBay = lazy(() => import('./ui/pages/my/MyBotBay'));
const OrderPage = lazy(() => import('./ui/pages/OrderPage'));
const UnboxPage = lazy(() => import('./ui/pages/UnboxPage'));
const ReturnPage = lazy(() => import('./ui/pages/ReturnPage'));
const CasePage = lazy(() => import('./ui/pages/CasePage'));
const SellPage = lazy(() => import('./ui/pages/SellPage'));
const SellerHub = lazy(() => import('./ui/pages/seller/SellerHub'));
const HelpPage = lazy(() => import('./ui/pages/HelpPage'));
const AuthCenter = lazy(() => import('./ui/pages/AuthCenter'));
const DealsPage = lazy(() => import('./ui/pages/DealsPage'));
const SaleDetail = lazy(() => import('./ui/pages/seller/SaleDetail'));
const StorePage = lazy(() => import('./ui/pages/StorePage'));
const NotFound = lazy(() => import('./ui/pages/NotFound'));

function useThemeSync() {
  const theme = useGame((s) => s.settings.theme);
  const reduced = useGame((s) => s.settings.reducedMotion);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    try {
      localStorage.setItem('botbay-theme', theme);
    } catch {
      /* ignore */
    }
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    const sys = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.documentElement.classList.toggle('reduce-motion', reduced || sys);
  }, [reduced]);
}

function BrowseRedirect() {
  const { cat } = useParams();
  return <Navigate to={`/search?cat=${cat}`} replace />;
}

export function App() {
  useThemeSync();
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <ShortcutsLayer />
      <WelcomeModal />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="b/:cat" element={<BrowseRedirect />} />
          <Route path="itm/:id" element={<ListingPage />} />
          <Route path="usr/:id" element={<ProfilePage />} />
          <Route path="str/:slug" element={<StorePage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="checkout/done/:orderId" element={<OrderConfirmation />} />
          <Route path="my" element={<MyBotBay />} />
          <Route path="my/:tab" element={<MyBotBay />} />
          <Route path="my/:tab/:sub" element={<MyBotBay />} />
          <Route path="order/:id" element={<OrderPage />} />
          <Route path="unbox/:id" element={<UnboxPage />} />
          <Route path="return/:id" element={<ReturnPage />} />
          <Route path="case/:id" element={<CasePage />} />
          <Route path="sell" element={<SellPage />} />
          <Route path="sell/draft/:draftId" element={<SellPage />} />
          <Route path="sell/inventory/:invId" element={<SellPage />} />
          <Route path="sell/relist/:listingId" element={<SellPage />} />
          <Route path="sell/bulk" element={<BulkSellPage />} />
          <Route path="sh" element={<SellerHub />} />
          <Route path="sh/:tab" element={<SellerHub />} />
          <Route path="seller" element={<SellerHub />} />
          <Route path="seller/:tab" element={<SellerHub />} />
          <Route path="sale/:id" element={<SaleDetail />} />
          <Route path="promote/:id" element={<PromotePage />} />
          <Route path="help" element={<HelpPage />} />
          <Route path="help/:topic" element={<HelpPage />} />
          <Route path="auth-center" element={<AuthCenter />} />
          <Route path="deals" element={<DealsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
