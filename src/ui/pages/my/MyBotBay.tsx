import { lazy, Suspense, type ComponentType } from 'react';
import { Link, NavLink, Navigate, useParams } from 'react-router-dom';
import { LayoutDashboard, History, Gavel, Heart, ShoppingBag, Boxes, Bookmark, MessagesSquare, Bell, RotateCcw, Star, Wallet, BarChart3, Settings, Store, type LucideIcon } from 'lucide-react';
import { useGame } from '../../../store/game';
import { MyAvatar } from '../../components/Avatar';
import { PageSkeleton } from '../../components/PageSkeleton';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { cx, money } from '../../format';
import { useTitle } from '../../hooks';

export type MyTab = 'summary' | 'recent' | 'bids' | 'watchlist' | 'purchases' | 'inventory' | 'saved' | 'messages' | 'notifications' | 'returns' | 'feedback' | 'wallet' | 'stats' | 'settings';

const TABS: { id: MyTab; label: string; icon: LucideIcon; group: 'Buying' | 'Account' | '' }[] = [
  { id: 'summary', label: 'Summary', icon: LayoutDashboard, group: '' },
  { id: 'recent', label: 'Recently viewed', icon: History, group: 'Buying' },
  { id: 'bids', label: 'Bids & offers', icon: Gavel, group: 'Buying' },
  { id: 'watchlist', label: 'Watchlist', icon: Heart, group: 'Buying' },
  { id: 'purchases', label: 'Purchases', icon: ShoppingBag, group: 'Buying' },
  { id: 'inventory', label: 'Inventory', icon: Boxes, group: 'Buying' },
  { id: 'saved', label: 'Saved searches & sellers', icon: Bookmark, group: 'Buying' },
  { id: 'returns', label: 'Returns & cases', icon: RotateCcw, group: 'Buying' },
  { id: 'messages', label: 'Messages', icon: MessagesSquare, group: 'Account' },
  { id: 'notifications', label: 'Notifications', icon: Bell, group: 'Account' },
  { id: 'feedback', label: 'Feedback', icon: Star, group: 'Account' },
  { id: 'wallet', label: 'Wallet & BotBucks', icon: Wallet, group: 'Account' },
  { id: 'stats', label: 'Stats & achievements', icon: BarChart3, group: 'Account' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Account' },
];

const PAGES: Record<MyTab, ComponentType> = {
  summary: lazy(() => import('./Summary')),
  recent: lazy(() => import('./Recent')),
  bids: lazy(() => import('./Bids')),
  watchlist: lazy(() => import('./Watchlist')),
  purchases: lazy(() => import('./Purchases')),
  inventory: lazy(() => import('./Inventory')),
  saved: lazy(() => import('./Saved')),
  messages: lazy(() => import('./Messages')),
  notifications: lazy(() => import('./Notifications')),
  returns: lazy(() => import('./Returns')),
  feedback: lazy(() => import('./Feedback')),
  wallet: lazy(() => import('./WalletPage')),
  stats: lazy(() => import('./Stats')),
  settings: lazy(() => import('./SettingsPage')),
};

export default function MyBotBay() {
  const { tab = 'summary' } = useParams();
  const t = (TABS.find((x) => x.id === tab)?.id ?? null) as MyTab | null;
  const profile = useGame((s) => s.profile);
  const wallet = useGame((s) => s.wallet);
  const unreadMsgs = useGame((s) => s.threads.reduce((a, th) => a + th.unread, 0));
  const unreadNotifs = useGame((s) => s.notifications.filter((n) => !n.read).length);
  const watchCount = useGame((s) => s.watchlist.length);
  const openCases = useGame((s) => s.cases.filter((c) => !c.status.startsWith('closed')).length);
  const toUnbox = useGame((s) => s.purchases.filter((p) => p.status === 'delivered' && !p.unboxed).length);
  useTitle(`My BotBay: ${TABS.find((x) => x.id === t)?.label ?? ''}`);
  if (!t) return <Navigate to="/my" replace />;
  const Page = PAGES[t];
  const badge: Partial<Record<MyTab, number>> = { messages: unreadMsgs, notifications: unreadNotifs, watchlist: watchCount, returns: openCases, purchases: toUnbox };
  let lastGroup = '';
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="min-w-0 lg:sticky lg:top-28 lg:self-start">
        <div className="mb-4 hidden items-center gap-3 lg:flex">
          <MyAvatar size={44} />
          <div className="min-w-0">
            <Link to="/usr/me" className="block truncate font-bold hover:underline">
              {profile.username}
            </Link>
            <div className="text-xs text-fg-3">{money(wallet)} balance</div>
          </div>
        </div>
        <nav aria-label="My BotBay" className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {TABS.map((x) => {
            const head = x.group && x.group !== lastGroup ? x.group : null;
            lastGroup = x.group || lastGroup;
            const n = badge[x.id] ?? 0;
            return (
              <div key={x.id} className="contents">
                {head && <div className="mt-3 mb-1 hidden px-3 text-[11px] font-bold tracking-wide text-fg-3 uppercase lg:block">{head}</div>}
                <NavLink
                  to={x.id === 'summary' ? '/my' : `/my/${x.id}`}
                  end={x.id === 'summary'}
                  className={({ isActive }) =>
                    cx(
                      'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition',
                      isActive || x.id === t ? 'bg-bb-teal-50 text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal' : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                    )
                  }
                >
                  <x.icon size={16} aria-hidden />
                  <span className="flex-1">{x.label}</span>
                  {n > 0 && (
                    <span className={cx('min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold', x.id === 'watchlist' ? 'bg-surface-3 text-fg-2' : 'bg-bb-orange-600 text-white')}>
                      {n > 99 ? '99+' : n}
                    </span>
                  )}
                </NavLink>
              </div>
            );
          })}
          <div className="mt-3 hidden border-t border-line pt-3 lg:block">
            <Link to="/sh" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-bb-violet hover:bg-surface-2">
              <Store size={16} /> Seller Hub
            </Link>
          </div>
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

/** Small shared heading for My BotBay tabs. */
export function TabHeader({ title, sub, action, level = 1 }: { title: string; sub?: React.ReactNode; action?: React.ReactNode; level?: 1 | 2 }) {
  const H = level === 1 ? 'h1' : 'h2';
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <H className="text-2xl font-black tracking-tight">{title}</H>
        {sub && <p className="mt-0.5 text-sm text-fg-2">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
