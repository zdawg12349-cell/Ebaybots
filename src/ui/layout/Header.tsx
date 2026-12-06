import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ShoppingCart, Heart, ChevronDown, Menu, X, Wallet, Coins, Gauge, User } from 'lucide-react';
import { CategoryIcon } from '../components/CategoryIcon';
import { getCatalog, getCategory } from '../../catalog';
import { TOP_CATEGORIES } from '../../catalog/taxonomy';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import { markAllNotificationsRead, markNotificationRead } from '../../sim/actions';
import { Logo } from './Logo';
import { SearchBar } from './SearchBar';
import { cx, money, ago } from '../format';
import { searchHref } from '../searchUrl';
import { NotifIcon } from '../components/NotifIcon';

function useOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) fn();
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, fn]);
}

function Dropdown({
  label,
  children,
  align = 'right',
  ariaLabel,
  badge,
}: {
  label: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  align?: 'left' | 'right';
  ariaLabel?: string;
  badge?: number;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useOutside(ref, close);
  const loc = useLocation();
  useEffect(close, [loc.pathname]);
  return (
    <div ref={ref} className="relative" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={ariaLabel}
        className="relative inline-flex items-center gap-1 rounded-full px-2 py-1.5 text-fg-2 hover:bg-surface-3 hover:text-fg"
      >
        {label}
        {!!badge && (
          <span className="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bb-red-600 px-1 text-[10px] font-bold text-white">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
      {open && <div className={cx('animate-fade absolute top-full z-50 mt-2 rounded-2xl border border-line bg-surface shadow-2xl', align === 'right' ? 'right-0' : 'left-0')}>{children(close)}</div>}
    </div>
  );
}

function NotificationsMenu() {
  const notifs = useGame((s) => s.notifications);
  const unread = notifs.filter((n) => !n.read).length;
  const now = useNow(15000);
  const nav = useNavigate();
  return (
    <Dropdown ariaLabel={`Notifications${unread ? `, ${unread} unread` : ''}`} badge={unread} label={<Bell size={21} />}>
      {(close) => (
        <div className="w-[min(92vw,380px)]">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <span className="font-bold">Notifications</span>
            {unread > 0 && (
              <button className="link text-xs font-semibold" onClick={markAllNotificationsRead}>
                Mark all as read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {notifs.length === 0 && <li className="px-4 py-8 text-center text-sm text-fg-3">You're all caught up.</li>}
            {notifs.slice(0, 12).map((n) => (
              <li key={n.id}>
                <button
                  className={cx('flex w-full gap-3 px-4 py-3 text-left hover:bg-surface-2', !n.read && 'bg-bb-teal-50/60 dark:bg-bb-teal/10')}
                  onClick={() => {
                    markNotificationRead(n.id);
                    close();
                    if (n.link) nav(n.link);
                  }}
                >
                  <NotifIcon type={n.type} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg">{n.title}</span>
                    {n.body && <span className="line-clamp-2 block text-xs text-fg-2">{n.body}</span>}
                    <span className="mt-0.5 block text-[11px] text-fg-3">{ago(n.t, now)}</span>
                  </span>
                  {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-bb-teal-600" role="img" aria-label="unread" />}
                </button>
              </li>
            ))}
          </ul>
          <Link to="/my/notifications" onClick={close} className="block border-t border-line px-4 py-3 text-center text-sm font-semibold text-bb-teal hover:bg-surface-2 dark:text-bb-teal">
            See all notifications
          </Link>
        </div>
      )}
    </Dropdown>
  );
}

const MY_LINKS: [string, string][] = [
  ['/my', 'Summary'],
  ['/my/recent', 'Recently viewed'],
  ['/my/bids', 'Bids & offers'],
  ['/my/watchlist', 'Watchlist'],
  ['/my/purchases', 'Purchase history'],
  ['/my/inventory', 'Inventory'],
  ['/sh', 'Selling (Seller Hub)'],
  ['/my/saved', 'Saved searches & sellers'],
  ['/my/messages', 'Messages'],
  ['/my/returns', 'Returns & disputes'],
  ['/my/wallet', 'Wallet & BotBucks'],
  ['/my/stats', 'Stats & achievements'],
  ['/my/settings', 'Settings'],
];

function CategoryMenu() {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<string>(TOP_CATEGORIES[0].id);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, loc.search]);
  const c = getCatalog();
  const top = getCategory(hover)!;
  return (
    <div ref={ref} className="relative hidden lg:block" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-fg-2 hover:bg-surface-3 hover:text-fg">
        Shop by category <ChevronDown size={14} className={cx('transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="animate-fade absolute top-full left-0 z-50 mt-2 flex w-[760px] overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
          <ul className="w-64 border-r border-line bg-surface-2 py-2">
            {TOP_CATEGORIES.map((t) => {
              return (
                <li key={t.id}>
                  <Link
                    to={searchHref({ cat: t.id })}
                    onMouseEnter={() => setHover(t.id)}
                    onFocus={() => setHover(t.id)}
                    className={cx('flex items-center gap-2.5 px-4 py-1.5 text-sm', hover === t.id ? 'bg-surface font-semibold text-fg' : 'text-fg-2')}
                  >
                    <CategoryIcon name={t.icon} size={15} /> {t.name}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="flex-1 p-5">
            <Link to={searchHref({ cat: top.id })} className="text-lg font-bold hover:underline">
              {top.name}
            </Link>
            <p className="mt-0.5 text-sm text-fg-3">{TOP_CATEGORIES.find((t) => t.id === top.id)?.blurb}</p>
            <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2">
              {top.children.map((id) => (
                <li key={id}>
                  <Link to={searchHref({ cat: id })} className="text-sm text-fg-2 hover:text-fg hover:underline">
                    {getCategory(id)!.name} <span className="text-fg-3">({c.byLeaf.get(id)?.length ?? 0})</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export function Header() {
  const wallet = useGame((s) => s.wallet);
  const botbucks = useGame((s) => s.botbucks);
  const cartCount = useGame((s) => s.cart.filter((c) => !c.saved).length);
  const watchCount = useGame((s) => s.watchlist.length);
  const username = useGame((s) => s.profile.username);
  const speed = useGame((s) => s.clock.speed);
  const unreadMsgs = useGame((s) => s.threads.reduce((a, t) => a + t.unread, 0));
  const [mobile, setMobile] = useState(false);
  const loc = useLocation();
  useEffect(() => setMobile(false), [loc.pathname, loc.search]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <a href="#main" className="sr-only z-50 rounded bg-bb-teal-600 px-3 py-2 text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2">
        Skip to main content
      </a>
      {/* utility strip */}
      <div className="hidden border-b border-line text-xs text-fg-2 md:block">
        <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-1.5">
          <span>
            Hi{' '}
            <Link to="/my/settings" className="link font-semibold">
              {username}
            </Link>
            !
          </span>
          <Link to="/deals" className="hover:text-fg hover:underline">
            Daily Deals
          </Link>
          <Link to="/auth-center" className="hover:text-fg hover:underline">
            Authenticity Guarantee
          </Link>
          <Link to="/help" className="hover:text-fg hover:underline">
            Help &amp; Contact
          </Link>
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
            Simulation: fake money, bot users
          </span>
          <Link to="/my/wallet" className="inline-flex items-center gap-1 font-semibold text-fg hover:underline" title="Wallet balance (simulated)">
            <Wallet size={13} /> {money(wallet)}
          </Link>
          <Link to="/my/wallet" className="inline-flex items-center gap-1 hover:underline" title="BotBucks rewards">
            <Coins size={13} /> {money(botbucks)} BotBucks
          </Link>
          <Link to="/my/settings#clock" className="inline-flex items-center gap-1 hover:underline" title="Simulation speed">
            <Gauge size={13} /> {speed}×
          </Link>
        </div>
      </div>
      {/* main row */}
      <div className="mx-auto flex max-w-[1400px] items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
        <button className="rounded-full p-2 hover:bg-surface-3 lg:hidden" onClick={() => setMobile(true)} aria-label="Open menu">
          <Menu size={22} />
        </button>
        <Link to="/" className="shrink-0" aria-label="BotBay home">
          <Logo size={30} />
        </Link>
        <CategoryMenu />
        <SearchBar className="hidden flex-1 sm:block" />
        <nav className="ml-auto flex items-center gap-0.5 sm:ml-0" aria-label="Account">
          <Link to="/sell" className="hidden rounded-full px-3 py-2 text-sm font-semibold text-fg-2 hover:bg-surface-3 hover:text-fg xl:inline-flex">
            Sell
          </Link>
          <Link to="/my/watchlist" className="relative hidden rounded-full p-2 text-fg-2 hover:bg-surface-3 hover:text-fg md:inline-flex" aria-label={`Watchlist, ${watchCount} items`}>
            <Heart size={21} />
            {watchCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bb-ink px-1 text-[10px] font-bold text-white dark:bg-white dark:text-bb-ink">
                {watchCount}
              </span>
            )}
          </Link>
          <Dropdown
            ariaLabel="My BotBay"
            badge={unreadMsgs}
            label={
              <span className="inline-flex items-center gap-1 text-sm font-semibold">
                <User size={20} className="md:hidden" />
                <span className="hidden md:inline">My BotBay</span>
                <ChevronDown size={14} className="hidden md:inline" />
              </span>
            }
          >
            {(close) => (
              <ul className="w-60 py-2" role="menu">
                {MY_LINKS.map(([to, label]) => (
                  <li key={to} role="none">
                    <NavLink
                      role="menuitem"
                      to={to}
                      end
                      onClick={close}
                      className={({ isActive }) => cx('flex items-center justify-between px-4 py-1.5 text-sm hover:bg-surface-2', isActive ? 'font-semibold text-fg' : 'text-fg-2')}
                    >
                      {label}
                      {label === 'Messages' && unreadMsgs > 0 && <span className="rounded-full bg-bb-red-600 px-1.5 text-[10px] font-bold text-white">{unreadMsgs}</span>}
                    </NavLink>
                  </li>
                ))}
              </ul>
            )}
          </Dropdown>
          <NotificationsMenu />
          <Link to="/cart" className="relative rounded-full p-2 text-fg-2 hover:bg-surface-3 hover:text-fg" aria-label={`Cart, ${cartCount} items`}>
            <ShoppingCart size={22} />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-bb-orange-600 px-1 text-[10px] font-bold text-white">{cartCount}</span>
            )}
          </Link>
        </nav>
      </div>
      <div className="px-3 pb-2.5 sm:hidden">
        <SearchBar />
      </div>

      {mobile && (
        <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="animate-fade absolute inset-0 bg-black/50" onClick={() => setMobile(false)} />
          <div className="animate-slide-up absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col overflow-y-auto bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <Logo size={26} />
              <button onClick={() => setMobile(false)} className="rounded-full p-2 hover:bg-surface-3" aria-label="Close menu">
                <X size={20} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 border-b border-line p-4 text-sm">
              <Link to="/my/wallet" className="rounded-xl bg-surface-2 p-3">
                <div className="text-xs text-fg-3">Wallet</div>
                <div className="font-bold">{money(wallet)}</div>
              </Link>
              <Link to="/my/wallet" className="rounded-xl bg-surface-2 p-3">
                <div className="text-xs text-fg-3">BotBucks</div>
                <div className="font-bold">{money(botbucks)}</div>
              </Link>
            </div>
            <nav className="p-2" aria-label="Main">
              {[['/', 'Home'], ['/sell', 'Sell an item'], ['/sh', 'Seller Hub'], ['/deals', 'Daily Deals'], ['/auth-center', 'Authenticity Guarantee'], ...MY_LINKS, ['/help', 'Help & Contact']].map(
                ([to, label]) => (
                  <Link key={to + label} to={to} className="block rounded-lg px-3 py-2 text-sm text-fg-2 hover:bg-surface-3 hover:text-fg">
                    {label}
                  </Link>
                ),
              )}
            </nav>
            <div className="border-t border-line p-2">
              <div className="px-3 py-2 text-xs font-semibold tracking-wide text-fg-3 uppercase">Categories</div>
              {TOP_CATEGORIES.map((t) => (
                <Link key={t.id} to={searchHref({ cat: t.id })} className="block rounded-lg px-3 py-2 text-sm text-fg-2 hover:bg-surface-3 hover:text-fg">
                  {t.name}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
