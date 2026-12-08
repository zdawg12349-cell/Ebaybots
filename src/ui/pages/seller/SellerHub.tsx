import { lazy, Suspense, type ComponentType } from 'react';
import { Link, NavLink, Navigate, useParams } from 'react-router-dom';
import { LayoutDashboard, Tag, PackageCheck, Archive, FileText, HandCoins, MessageCircleQuestion, Gauge, Search, Megaphone, Plus, Store, type LucideIcon } from 'lucide-react';
import { useGame } from '../../../store/game';
import { PageSkeleton } from '../../components/PageSkeleton';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { cx } from '../../format';
import { useTitle } from '../../hooks';

export type HubTab = 'overview' | 'active' | 'orders' | 'unsold' | 'drafts' | 'offers' | 'questions' | 'performance' | 'research' | 'marketing' | 'store';

const TABS: { id: HubTab; label: string; icon: LucideIcon; group: '' | 'Listings' | 'Grow' }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: '' },
  { id: 'orders', label: 'Orders', icon: PackageCheck, group: 'Listings' },
  { id: 'active', label: 'Active listings', icon: Tag, group: 'Listings' },
  { id: 'unsold', label: 'Unsold & ended', icon: Archive, group: 'Listings' },
  { id: 'drafts', label: 'Drafts', icon: FileText, group: 'Listings' },
  { id: 'offers', label: 'Offers', icon: HandCoins, group: 'Listings' },
  { id: 'questions', label: 'Buyer questions', icon: MessageCircleQuestion, group: 'Listings' },
  { id: 'performance', label: 'Performance', icon: Gauge, group: 'Grow' },
  { id: 'research', label: 'Product research', icon: Search, group: 'Grow' },
  { id: 'marketing', label: 'Marketing', icon: Megaphone, group: 'Grow' },
  { id: 'store', label: 'Store', icon: Store, group: 'Grow' },
];

/** old/alternate names that may appear in saved notifications */
const ALIAS: Record<string, HubTab> = { sold: 'orders', listings: 'active', ended: 'unsold' };

const PAGES: Record<HubTab, ComponentType> = {
  overview: lazy(() => import('./Overview')),
  active: lazy(() => import('./Listings').then((m) => ({ default: m.ActiveListings }))),
  orders: lazy(() => import('./Orders')),
  unsold: lazy(() => import('./Listings').then((m) => ({ default: m.UnsoldListings }))),
  drafts: lazy(() => import('./Drafts')),
  offers: lazy(() => import('./Offers')),
  questions: lazy(() => import('./Questions')),
  performance: lazy(() => import('./Performance')),
  research: lazy(() => import('./Research')),
  marketing: lazy(() => import('./Marketing')),
  store: lazy(() => import('./StoreTab')),
};

export default function SellerHub() {
  const { tab = 'overview' } = useParams();
  const resolved = (ALIAS[tab] ?? tab) as HubTab;
  const t = TABS.find((x) => x.id === resolved)?.id ?? null;
  const toShip = useGame((s) => s.sales.filter((x) => x.status === 'awaiting_shipment').length);
  const offers = useGame((s) => s.botOffers.filter((o) => o.status === 'pending' && s.listings.some((l) => l.id === o.listingId && l.status === 'active')).length);
  const questions = useGame((s) => s.questions.filter((q) => !q.answer).length);
  const drafts = useGame((s) => s.drafts.length);
  const active = useGame((s) => s.listings.filter((l) => l.status === 'active').length);
  useTitle(`Seller Hub: ${TABS.find((x) => x.id === t)?.label ?? ''}`);
  if (!t) return <Navigate to="/sh" replace />;
  if (ALIAS[tab]) return <Navigate to={`/sh/${resolved}`} replace />;
  const Page = PAGES[t];
  const badge: Partial<Record<HubTab, { n: number; hot: boolean }>> = {
    orders: { n: toShip, hot: true },
    offers: { n: offers, hot: true },
    questions: { n: questions, hot: true },
    drafts: { n: drafts, hot: false },
    active: { n: active, hot: false },
  };
  let lastGroup = '';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-28 lg:self-start">
        <div className="mb-4 hidden lg:block">
          <div className="text-xs font-bold tracking-wide text-bb-violet uppercase">Seller Hub</div>
          <Link to="/sell" className="btn-primary mt-3 w-full">
            <Plus size={16} /> Create listing
          </Link>
        </div>
        <nav aria-label="Seller Hub" className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {TABS.map((x) => {
            const head = x.group && x.group !== lastGroup ? x.group : null;
            lastGroup = x.group || lastGroup;
            const b = badge[x.id];
            return (
              <div key={x.id} className="contents">
                {head && <div className="mt-3 mb-1 hidden px-3 text-[11px] font-bold tracking-wide text-fg-3 uppercase lg:block">{head}</div>}
                <NavLink
                  to={x.id === 'overview' ? '/sh' : `/sh/${x.id}`}
                  end={x.id === 'overview'}
                  className={({ isActive }) =>
                    cx(
                      'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition',
                      isActive || x.id === t ? 'bg-bb-violet/10 text-bb-violet' : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                    )
                  }
                >
                  <x.icon size={16} aria-hidden />
                  <span className="flex-1">{x.label}</span>
                  {b && b.n > 0 && (
                    <span className={cx('min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold', b.hot ? 'bg-bb-orange-600 text-white' : 'bg-surface-3 text-fg-2')}>
                      {b.n > 99 ? '99+' : b.n}
                    </span>
                  )}
                </NavLink>
              </div>
            );
          })}
          <Link to="/sell" className="btn-primary btn-sm shrink-0 lg:hidden">
            <Plus size={14} /> List
          </Link>
        </nav>
      </aside>
      <section className="min-w-0">
        <ErrorBoundary resetKey={t}>
          <Suspense fallback={<PageSkeleton />}>
            <Page />
          </Suspense>
        </ErrorBoundary>
      </section>
    </div>
  );
}

/** Shared heading for Seller Hub tabs. */
export function HubHeader({ title, sub, action }: { title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-black tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-fg-2">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
