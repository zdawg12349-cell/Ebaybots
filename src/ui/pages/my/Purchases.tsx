import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag, PackageOpen, Truck, RotateCcw, Star, Search, ShieldAlert } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { STATUS_LABEL, statusAt } from '../../../shipping/shipping';
import { canOpenCase } from '../../../returns/cases';
import { getItem, CONDITION_SHORT } from '../../../catalog';
import { ItemImage } from '../../components/ItemImage';
import { userHandle } from '../../components/Avatar';
import { EmptyState, Countdown } from '../../components/ui';
import { purchaseCover } from '../../purchasePhoto';
import { searchHref } from '../../searchUrl';
import { money, cx, dateShort } from '../../format';
import { TabHeader } from './MyBotBay';

type F = 'all' | 'transit' | 'unbox' | 'delivered' | 'returns';

export default function Purchases() {
  const purchases = useGame((s) => s.purchases);
  const orders = useGame((s) => s.orders);
  const now = useNow(1000);
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const live = (p: (typeof purchases)[number]) => (p.status === 'auth_failed' ? 'auth_failed' : statusAt(p.timeline, now));
  const shown = purchases.filter((p) => {
    const s = live(p);
    if (q && !p.title.toLowerCase().includes(q.toLowerCase())) return false;
    if (f === 'transit') return s !== 'delivered' && s !== 'auth_failed';
    if (f === 'unbox') return s === 'delivered' && !p.unboxed;
    if (f === 'delivered') return s === 'delivered';
    if (f === 'returns') return !!p.caseId || p.decision === 'refunded' || p.decision === 'returned';
    return true;
  });
  if (!purchases.length)
    return (
      <div>
        <TabHeader title="Purchases" />
        <EmptyState
          icon={<ShoppingBag size={26} />}
          title="You haven’t bought anything yet"
          body="Your $1,000 starting balance is burning a hole in your pocket."
          action={
            <Link to="/deals" className="btn-primary">
              See today’s deals
            </Link>
          }
        />
      </div>
    );
  return (
    <div>
      <TabHeader title="Purchases" sub={`${purchases.length} item${purchases.length > 1 ? 's' : ''} across ${orders.length} order${orders.length > 1 ? 's' : ''}`} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['all', 'transit', 'unbox', 'delivered', 'returns'] as F[]).map((x) => (
          <button key={x} className={cx('chip', f === x && 'chip-on')} onClick={() => setF(x)} aria-pressed={f === x}>
            {{ all: 'All', transit: 'On the way', unbox: 'Ready to unbox', delivered: 'Delivered', returns: 'Returns & refunds' }[x]}
          </button>
        ))}
        <div className="relative ml-auto">
          <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
          <input className="input h-9 w-56 pl-8" placeholder="Search purchases" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search purchases" />
        </div>
      </div>
      <ul className="space-y-3">
        {shown.map((p) => {
          const s = live(p);
          const order = orders.find((o) => o.id === p.orderId);
          const delivered = s === 'delivered';
          return (
            <li key={p.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 px-4 py-2 text-xs text-fg-3">
                <span>
                  Order {order?.number ?? '—'} · {dateShort(p.timeline.placed)}
                </span>
                <span>
                  Seller{' '}
                  <Link to={`/usr/${p.sellerId}`} className="link">
                    {userHandle(p.sellerId)}
                  </Link>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 p-4">
                <Link to={`/order/${p.id}`}>
                  <ItemImage desc={purchaseCover(p)} alt="" className="h-20 w-20 rounded-xl" />
                </Link>
                <div className="min-w-0 flex-1">
                  <div className={cx('text-sm font-bold', s === 'auth_failed' ? 'text-bb-red' : delivered ? 'text-bb-green' : 'text-bb-teal')}>
                    {s === 'auth_failed' ? (
                      <span className="inline-flex items-center gap-1">
                        <ShieldAlert size={14} /> Failed authentication: refunded
                      </span>
                    ) : delivered ? (
                      p.decision === 'refunded' ? (
                        'Refunded'
                      ) : p.decision === 'returned' ? (
                        'Returned'
                      ) : p.caseId ? (
                        'Return in progress'
                      ) : p.unboxed ? (
                        p.invId ? (
                          'Delivered · in your inventory'
                        ) : (
                          'Delivered · unboxed'
                        )
                      ) : (
                        'Delivered · ready to unbox'
                      )
                    ) : (
                      <>
                        {STATUS_LABEL[s]} · arrives in <Countdown end={p.timeline.delivered} compact />
                      </>
                    )}
                  </div>
                  <Link to={`/order/${p.id}`} className="line-clamp-2 text-sm font-medium hover:underline">
                    {p.title}
                  </Link>
                  <div className="text-xs text-fg-3">
                    {CONDITION_SHORT[p.condition]} · {money(p.price)}
                    {p.shipping ? ` + ${money(p.shipping)} shipping` : ''} · {p.via === 'auction' ? 'Won auction' : p.via === 'offer' ? 'Best Offer accepted' : 'Buy It Now'}
                  </div>
                </div>
                <div className="flex w-full flex-wrap justify-end gap-2 sm:w-auto sm:flex-col">
                  {delivered && !p.unboxed && (
                    <Link to={`/unbox/${p.id}`} className="btn-primary btn-sm">
                      <PackageOpen size={14} /> Unbox it now
                    </Link>
                  )}
                  {!delivered && s !== 'auth_failed' && (
                    <Link to={`/order/${p.id}`} className="btn-primary btn-sm">
                      <Truck size={14} /> Track package
                    </Link>
                  )}
                  {delivered && p.unboxed && canOpenCase(p) && (
                    <Link to={`/return/${p.id}`} className="btn-secondary btn-sm">
                      <RotateCcw size={14} /> Return item
                    </Link>
                  )}
                  {p.caseId && (
                    <Link to={`/case/${p.caseId}`} className="btn-secondary btn-sm">
                      View case
                    </Link>
                  )}
                  {delivered && !p.feedbackLeft && (
                    <Link to={`/my/feedback?leave=${p.id}`} className="btn-ghost btn-sm">
                      <Star size={14} /> Leave feedback
                    </Link>
                  )}
                  <Link to={searchHref({ q: getItem(p.itemId).name })} className="btn-ghost btn-sm">
                    Buy another
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
        {!shown.length && <li className="card p-8 text-center text-sm text-fg-3">No purchases match.</li>}
      </ul>
    </div>
  );
}
