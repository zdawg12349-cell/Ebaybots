import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { PackageOpen, Gavel, Heart, MessagesSquare, Truck, Wallet, TrendingUp, Boxes, ArrowRight, Store, HandCoins } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { computeStats } from '../../../economy/economy';
import { getListing, auctionFor, isActive } from '../../../sim/market';
import { STATUS_LABEL, statusAt } from '../../../shipping/shipping';
import { ItemImage } from '../../components/ItemImage';
import { purchaseCover } from '../../purchasePhoto';
import { coverPhoto } from '../../../images/photos';
import { Countdown } from '../../components/ui';
import { money, cx, ago } from '../../format';
import { TabHeader } from './MyBotBay';

function Tile({ icon: I, label, value, to, tone }: { icon: typeof Wallet; label: string; value: string; to: string; tone?: 'good' | 'bad' }) {
  return (
    <Link to={to} className="card group flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-bb-teal">
        <I size={19} />
      </span>
      <div className="min-w-0">
        <div className="text-xs text-fg-3">{label}</div>
        <div className={cx('truncate text-lg font-black tabular-nums', tone === 'good' && 'text-bb-green', tone === 'bad' && 'text-bb-red')}>{value}</div>
      </div>
    </Link>
  );
}

export default function Summary() {
  const now = useNow(1000);
  const st = useGame(
    useShallow((s) => ({
      wallet: s.wallet,
      botbucks: s.botbucks,
      inventory: s.inventory,
      sales: s.sales,
      ledger: s.ledger,
      purchases: s.purchases,
      auctions: s.auctions,
      watchlist: s.watchlist,
      threads: s.threads,
      offers: s.offers,
      botOffers: s.botOffers,
      listings: s.listings,
      username: s.profile.username,
    })),
  );
  const stats = computeStats();
  const toUnbox = st.purchases.filter((p) => p.status === 'delivered' && !p.unboxed);
  const inFlight = st.purchases.filter((p) => !['delivered', 'auth_failed', 'cancelled'].includes(statusAt(p.timeline, now)) && p.status !== 'auth_failed').slice(0, 4);
  const liveBids = st.auctions
    .filter((a) => !a.resolved)
    .map((a) => ({ a, L: getListing(a.listingId) }))
    .filter((x) => x.L && isActive(x.L, now))
    .slice(0, 4);
  const pendingOffers = st.offers.filter((o) => o.status === 'pending' || o.status === 'countered').length;
  const botOffers = st.botOffers.filter((o) => o.status === 'pending').length;
  const toShip = st.sales.filter((s) => s.status === 'awaiting_shipment').length;
  const unread = st.threads.reduce((a, t) => a + t.unread, 0);
  return (
    <div className="space-y-6">
      <TabHeader title={`Hi, ${st.username}`} sub="Here’s what’s happening with your buying and selling." />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile icon={Wallet} label="BotBay balance" value={money(st.wallet)} to="/my/wallet" />
        <Tile icon={TrendingUp} label="Net worth P/L" value={`${stats.pl >= 0 ? '+' : ''}${money(stats.pl)}`} to="/my/stats" tone={stats.pl >= 0 ? 'good' : 'bad'} />
        <Tile icon={Boxes} label="Inventory value" value={money(stats.invValue)} to="/my/inventory" />
        <Tile icon={HandCoins} label="BotBucks" value={money(st.botbucks)} to="/my/wallet" />
      </div>

      {(toUnbox.length > 0 || toShip > 0 || botOffers > 0 || unread > 0 || pendingOffers > 0) && (
        <section className="card divide-y divide-line">
          <h2 className="px-5 py-3 text-sm font-bold">Needs your attention</h2>
          {toUnbox.map((p) => (
            <Link key={p.id} to={`/unbox/${p.id}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
              <PackageOpen size={18} className="text-bb-orange" />
              <span className="flex-1">
                <strong>Package arrived:</strong> {p.title}
              </span>
              <span className="font-semibold text-bb-teal">Unbox it now →</span>
            </Link>
          ))}
          {toShip > 0 && (
            <Link to="/sh/orders" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
              <Truck size={18} className="text-bb-orange" />
              <span className="flex-1">
                <strong>{toShip}</strong> sold item{toShip > 1 ? 's' : ''} waiting to ship
              </span>
              <span className="font-semibold text-bb-teal">Ship now →</span>
            </Link>
          )}
          {botOffers > 0 && (
            <Link to="/sh/offers" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
              <HandCoins size={18} className="text-bb-violet" />
              <span className="flex-1">
                <strong>{botOffers}</strong> offer{botOffers > 1 ? 's' : ''} from buyers to review
              </span>
              <span className="font-semibold text-bb-teal">Respond →</span>
            </Link>
          )}
          {pendingOffers > 0 && (
            <Link to="/my/bids" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
              <Gavel size={18} className="text-bb-teal" />
              <span className="flex-1">
                <strong>{pendingOffers}</strong> of your offers are pending or countered
              </span>
              <span className="font-semibold text-bb-teal">View →</span>
            </Link>
          )}
          {unread > 0 && (
            <Link to="/my/messages" className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
              <MessagesSquare size={18} className="text-bb-teal" />
              <span className="flex-1">
                <strong>{unread}</strong> unread message{unread > 1 ? 's' : ''}
              </span>
              <span className="font-semibold text-bb-teal">Read →</span>
            </Link>
          )}
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">On the way</h2>
            <Link to="/my/purchases" className="link text-sm">
              All purchases
            </Link>
          </div>
          {inFlight.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-3">No packages in transit.</p>
          ) : (
            <ul className="space-y-3">
              {inFlight.map((p) => {
                const s = statusAt(p.timeline, now);
                const pct = Math.min(100, ((now - p.timeline.placed) / (p.timeline.delivered - p.timeline.placed)) * 100);
                return (
                  <li key={p.id}>
                    <Link to={`/order/${p.id}`} className="flex items-center gap-3 rounded-xl p-1 hover:bg-surface-2">
                      <ItemImage desc={purchaseCover(p)} alt="" className="h-14 w-14 shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{p.title}</div>
                        <div className="text-xs text-fg-3">
                          {STATUS_LABEL[s]} · arrives in <Countdown end={p.timeline.delivered} compact />
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-3">
                          <div className="h-full rounded-full bg-bb-teal-600" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">Active bids</h2>
            <Link to="/my/bids" className="link text-sm">
              Bids & offers
            </Link>
          </div>
          {liveBids.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-3">You’re not bidding on anything right now.</p>
          ) : (
            <ul className="space-y-3">
              {liveBids.map(({ a, L }) => {
                const s = auctionFor(L!, now);
                const winning = s.myStatus === 'winning';
                return (
                  <li key={a.listingId}>
                    <Link to={`/itm/${L!.id}`} className="flex items-center gap-3 rounded-xl p-1 hover:bg-surface-2">
                      <ItemImage desc={coverPhoto(L!)} alt="" className="h-14 w-14 shrink-0 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{L!.title}</div>
                        <div className="text-xs text-fg-3">
                          {money(s.price)} · {s.bidCount} bids · <Countdown end={L!.end} compact />
                        </div>
                      </div>
                      <span className={cx('badge', winning ? 'bg-green-50 text-bb-green dark:bg-green-500/10' : 'bg-red-50 text-bb-red dark:bg-red-500/10')}>{winning ? 'Winning' : 'Outbid'}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold">Recent activity</h2>
          <Link to="/my/wallet" className="link text-sm">
            Full ledger
          </Link>
        </div>
        <ul className="divide-y divide-line text-sm">
          {st.ledger.slice(0, 6).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 flex-1 truncate text-fg-2">{l.memo}</span>
              <span className="text-xs text-fg-3">{ago(l.t, now)}</span>
              <span className={cx('w-24 text-right font-semibold tabular-nums', l.amount >= 0 ? 'text-bb-green' : 'text-fg')}>
                {l.amount >= 0 ? '+' : '−'}
                {money(Math.abs(l.amount))}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Link to="/my/watchlist" className="card flex items-center gap-3 p-4 text-sm font-semibold hover:bg-surface-2">
          <Heart size={18} className="text-bb-red" /> Watchlist ({st.watchlist.length}) <ArrowRight size={14} className="ml-auto" />
        </Link>
        <Link to="/sh" className="card flex items-center gap-3 p-4 text-sm font-semibold hover:bg-surface-2">
          <Store size={18} className="text-bb-violet" /> Seller Hub ({st.listings.filter((l) => l.status === 'active').length} active) <ArrowRight size={14} className="ml-auto" />
        </Link>
        <Link to="/sell" className="card flex items-center gap-3 p-4 text-sm font-semibold hover:bg-surface-2">
          <Boxes size={18} className="text-bb-teal" /> Sell an item <ArrowRight size={14} className="ml-auto" />
        </Link>
      </div>
    </div>
  );
}
