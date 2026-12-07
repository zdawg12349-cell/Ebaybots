import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { PackageCheck, HandCoins, MessageCircleQuestion, FileText, Archive, ArrowRight, TrendingUp, Eye, Heart, Lightbulb, Plus, Layers } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { saleProfit, sellThroughRate } from '../../../economy/economy';
import { mySellerLevel, currentPrice } from '../../../sim/market';
import { coverPhoto } from '../../../images/photos';
import { ItemImage } from '../../components/ItemImage';
import { MiniChart } from '../../components/MiniChart';
import { SellerLevelBadge } from './shared';
import { HubHeader } from './SellerHub';
import { money, pct, ago, cx } from '../../format';
import { HOUR, DAY } from '../../../pricing/market';

const RANGES = [
  ['24h', DAY],
  ['7d', 7 * DAY],
  ['30d', 30 * DAY],
  ['All', Infinity],
] as const;

export default function Overview() {
  const now = useNow(5000);
  const sales = useGame((s) => s.sales);
  const listings = useGame((s) => s.listings);
  const counts = useGame(
    useShallow((s) => ({
      toShip: s.sales.filter((x) => x.status === 'awaiting_shipment').length,
      offers: s.botOffers.filter((o) => o.status === 'pending' && s.listings.some((l) => l.id === o.listingId && l.status === 'active')).length,
      questions: s.questions.filter((q) => !q.answer).length,
      drafts: s.drafts.length,
      unsold: s.listings.filter((l) => (l.status === 'unsold' || l.status === 'ended') && !(l.invId && s.inventory.find((i) => i.id === l.invId)?.listingId)).length,
      claims: s.cases.filter((c) => c.role === 'seller' && !c.status.startsWith('closed')).length,
    })),
  );
  const [range, setRange] = useState<(typeof RANGES)[number][0]>('All');
  const span = RANGES.find((r) => r[0] === range)![1];
  const valid = sales.filter((s) => s.status !== 'cancelled' && s.status !== 'returned');
  const inRange = valid.filter((s) => now - s.soldAt <= span);
  const gross = inRange.reduce((a, s) => a + s.price + s.shipping, 0);
  const net = inRange.reduce((a, s) => a + s.net - s.label, 0);
  const profit = inRange.filter((s) => s.invId).reduce((a, s) => a + saleProfit(s), 0);
  const active = listings.filter((l) => l.status === 'active');
  const level = mySellerLevel();
  const str = sellThroughRate();

  const series = useMemo(() => {
    const pts = [...valid].sort((a, b) => a.soldAt - b.soldAt).filter((s) => now - s.soldAt <= span);
    let v = 0;
    const out: { t: number; v: number }[] = [];
    if (pts.length) out.push({ t: Math.max(pts[0].soldAt - HOUR / 6, span === Infinity ? pts[0].soldAt - HOUR / 6 : now - span), v: 0 });
    for (const s of pts) {
      v += s.net - s.label;
      out.push({ t: s.soldAt, v: Math.round(v * 100) / 100 });
    }
    if (out.length) out.push({ t: now, v: out[out.length - 1].v });
    return out;
  }, [valid.length, span, Math.floor(now / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps

  const tasks = [
    { n: counts.toShip, label: `order${counts.toShip === 1 ? '' : 's'} to ship`, to: '/sh/orders', icon: PackageCheck, hot: true },
    { n: counts.claims, label: `open return${counts.claims === 1 ? '' : 's'} / claim${counts.claims === 1 ? '' : 's'}`, to: '/my/returns', icon: Archive, hot: true },
    { n: counts.offers, label: `offer${counts.offers === 1 ? '' : 's'} waiting for you`, to: '/sh/offers', icon: HandCoins, hot: true },
    { n: counts.questions, label: `unanswered question${counts.questions === 1 ? '' : 's'}`, to: '/sh/questions', icon: MessageCircleQuestion, hot: false },
    { n: counts.drafts, label: `draft${counts.drafts === 1 ? '' : 's'} to finish`, to: '/sh/drafts', icon: FileText, hot: false },
    { n: counts.unsold, label: `unsold item${counts.unsold === 1 ? '' : 's'} to relist`, to: '/sh/unsold', icon: Archive, hot: false },
  ].filter((t) => t.n > 0);

  const traffic = [...active].sort((a, b) => b.views + b.watchers * 4 - (a.views + a.watchers * 4)).slice(0, 5);

  return (
    <div className="space-y-6">
      <HubHeader
        title="Overview"
        sub={
          <span className="inline-flex flex-wrap items-center gap-2">
            Seller level: <SellerLevelBadge level={level} />
          </span>
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Link to="/sell/bulk" className="btn-secondary btn-sm">
              <Layers size={14} /> List in bulk
            </Link>
            <Link to="/sell" className="btn-primary btn-sm">
              <Plus size={14} /> Create listing
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={`Sales (${range})`} value={money(gross)} sub={`${inRange.length} order${inRange.length === 1 ? '' : 's'}`} />
        <Tile label="You earned" value={money(net)} sub="after fees and labels" />
        <Tile label="Flip profit" value={money(profit)} sub="vs. what you paid" tone={profit > 0 ? 'good' : profit < 0 ? 'bad' : undefined} />
        <Tile label="Sell-through" value={str ? pct(str * 100, 0) : '—'} sub={`${active.length} active listing${active.length === 1 ? '' : 's'}`} />
      </div>

      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold">
            <TrendingUp size={17} className="text-bb-teal" /> Earnings over time
          </h2>
          <div className="inline-flex rounded-lg bg-surface-2 p-0.5" role="group" aria-label="Time range">
            {RANGES.map(([l]) => (
              <button
                key={l}
                onClick={() => setRange(l)}
                aria-pressed={range === l}
                className={cx('rounded-md px-2.5 py-1 text-xs font-semibold', range === l ? 'bg-surface text-fg shadow' : 'text-fg-3 hover:text-fg')}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
        <MiniChart data={series} label="Cumulative earnings" stepped height={220} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-bold">Tasks</h2>
          {tasks.length === 0 ? (
            <p className="text-sm text-fg-3">You’re all caught up. 🎉</p>
          ) : (
            <ul className="-mx-2 divide-y divide-line">
              {tasks.map((t) => (
                <li key={t.to + t.label}>
                  <Link to={t.to} className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-surface-2">
                    <span className={cx('grid h-8 w-8 place-items-center rounded-full', t.hot ? 'bg-bb-orange/15 text-bb-orange' : 'bg-surface-3 text-fg-2')}>
                      <t.icon size={16} />
                    </span>
                    <span className="flex-1">
                      <strong className="tabular-nums">{t.n}</strong> {t.label}
                    </span>
                    <ArrowRight size={15} className="text-fg-3" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">Recent sales</h2>
            <Link to="/sh/orders" className="link text-xs">
              All orders
            </Link>
          </div>
          {sales.length === 0 ? (
            <p className="text-sm text-fg-3">No sales yet. List something and the bots will come.</p>
          ) : (
            <ul className="space-y-2">
              {sales.slice(0, 5).map((s) => (
                <li key={s.id}>
                  <Link to={`/sale/${s.id}`} className="flex items-center gap-3 rounded-lg p-1 hover:bg-surface-2">
                    <ItemImage desc={listingCover(s.listingId, listings) ?? { kind: 'stock', itemId: s.itemId }} alt="" className="h-11 w-11 shrink-0 rounded-md" localOnly />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{s.title}</div>
                      <div className="text-xs text-fg-3">
                        {ago(s.soldAt, now)} · {s.status.replace('_', ' ')}
                      </div>
                    </div>
                    <div className="text-right text-sm font-bold tabular-nums">{money(s.price)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold">Listing traffic</h2>
          <Link to="/sh/active" className="link text-xs">
            Manage listings
          </Link>
        </div>
        {traffic.length === 0 ? (
          <p className="text-sm text-fg-3">No active listings.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-fg-3">
                  <th className="pb-2 font-medium">Listing</th>
                  <th className="pb-2 text-right font-medium">Price</th>
                  <th className="pb-2 text-right font-medium">Views</th>
                  <th className="pb-2 text-right font-medium">Watchers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {traffic.map((L) => (
                  <tr key={L.id}>
                    <td className="py-2 pr-3">
                      <Link to={`/itm/${L.id}`} className="line-clamp-1 hover:underline">
                        {L.title}
                      </Link>
                    </td>
                    <td className="py-2 text-right tabular-nums">{money(currentPrice(L, now))}</td>
                    <td className="py-2 text-right tabular-nums">
                      <Eye size={12} className="mr-1 inline text-fg-3" />
                      {L.views}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <Heart size={12} className="mr-1 inline text-fg-3" />
                      {L.watchers}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-bb-violet/30 bg-bb-violet/5 p-5">
        <h2 className="mb-2 flex items-center gap-2 font-bold">
          <Lightbulb size={17} className="text-bb-violet" /> Selling tips
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-fg-2">
          <li>
            Check{' '}
            <Link to="/sh/research" className="link">
              Product research
            </Link>{' '}
            before pricing: bots compare your price with recent sold comps.
          </li>
          <li>Real photos, an honest condition and a clear description sell faster and avoid “not as described” returns.</li>
          <li>Free shipping and 30-day returns get more views. Promoted listings show higher in search.</li>
          <li>Ship within your handling time. Late shipments lower your seller level and your selling limits.</li>
        </ul>
      </section>
    </div>
  );
}

function listingCover(id: string, listings: ReturnType<typeof useGame.getState>['listings']) {
  const L = listings.find((l) => l.id === id);
  return L ? coverPhoto(L) : null;
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-fg-3">{label}</div>
      <div className={cx('mt-1 text-xl font-black tabular-nums', tone === 'good' && 'text-bb-green', tone === 'bad' && 'text-bb-red')}>{value}</div>
      {sub && <div className="text-xs text-fg-3">{sub}</div>}
    </div>
  );
}
