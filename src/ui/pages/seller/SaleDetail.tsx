import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Truck, Printer, MessageSquare, Star, AlertTriangle, Check, Clock, Copy, ShieldAlert, ShieldCheck, ThumbsUp, ThumbsDown, Minus, PackageX, HandHeart } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { shipSale, labelCostFor, leaveBuyerFeedback, insuranceFor } from '../../../sell/sell';
import { charityById } from '../../../sell/charity';
import { getBot } from '../../../bots/botGen';
import { getItem, CONDITION_LABEL, CONDITION_RANK } from '../../../catalog';
import { planShipment } from '../../../shipping/shipping';
import { planRoute } from '../../../shipping/route';
import { listingPhotos } from '../../../images/photos';
import { ME } from '../../../sim/auction';
import { ItemImage } from '../../components/ItemImage';
import { BotAvatar } from '../../components/Avatar';
import { ContactModal } from '../../components/ContactModal';
import { TrackingMap } from '../../components/TrackingMap';
import { Breadcrumbs, EmptyState, Modal, Stars } from '../../components/ui';
import { SaleStatusBadge } from './shared';
import { caseStatusLabel } from '../../../returns/labels';
import { useTitle } from '../../hooks';
import { money, cx, dateTime, timeLeft, ago } from '../../format';

const VIA: Record<string, string> = { bin: 'Buy It Now', auction: 'Auction', offer: 'Accepted offer', watchers: 'Offer to watchers' };

export default function SaleDetail() {
  const { id } = useParams();
  const now = useNow(1000);
  const sale = useGame((s) => s.sales.find((x) => x.id === id));
  const L = useGame((s) => (sale ? s.listings.find((l) => l.id === sale.listingId) : undefined));
  const c = useGame((s) => (sale?.caseId ? s.cases.find((x) => x.id === sale.caseId) : undefined));
  const fbIn = useGame((s) =>
    sale ? s.feedback.find((f) => f.to === ME && f.role === 'seller' && (f.saleId === sale.id || [`fb${sale.id}`, `fbneg${sale.id}`, `fbx${sale.id}`].includes(f.id))) : undefined,
  );
  const [ship, setShip] = useState(false);
  const [insure, setInsure] = useState(() => !!useGame.getState().settings.autoInsure);
  const [contact, setContact] = useState(false);
  useTitle(sale ? `Order: ${sale.title}` : 'Order');

  const plan = useMemo(() => {
    if (!sale?.shippedAt) return null;
    const sp = planShipment({ seed: sale.id, placedAt: sale.shippedAt, handlingMin: 0, speed: L?.speed ?? 'standard', item: getItem(sale.itemId), from: sale.from, to: sale.to, auth: false });
    return planRoute({ from: sale.from, to: sale.to, timeline: sp.timeline, auth: false, carrier: sp.carrier, status: 'in_transit' });
  }, [sale?.id, sale?.shippedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!sale)
    return (
      <EmptyState
        page
        title="Order not found"
        body="This sale doesn’t exist in your game."
        action={
          <Link to="/sh/orders" className="btn-primary">
            Back to orders
          </Link>
        }
      />
    );

  const bot = getBot(sale.buyerId);
  const photos = L ? listingPhotos(L) : [{ kind: 'stock' as const, itemId: sale.itemId }];
  const left = sale.shipBy - now;
  const overstated = CONDITION_RANK[sale.claimedCondition] > CONDITION_RANK[sale.trueCondition];
  const label = sale.label || labelCostFor(sale.id);
  const premium = sale.status === 'awaiting_shipment' ? insuranceFor(sale.id) : (sale.insured ?? 0);
  const paidIns = sale.insured ?? 0;
  const profit = sale.net - label - paidIns - sale.costBasis;
  const steps = [
    { label: 'Sold', at: sale.soldAt, done: true },
    { label: 'Shipped', at: sale.shippedAt, done: !!sale.shippedAt },
    { label: 'Delivered', at: sale.deliveredAt, done: !!sale.deliveredAt || sale.status === 'completed' || sale.status === 'claim' || sale.status === 'returned' },
    { label: 'Completed', at: undefined, done: sale.status === 'completed' },
  ];
  const broken = sale.status === 'cancelled' || sale.status === 'returned' || sale.status === 'lost';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Breadcrumbs items={[{ label: 'Seller Hub', to: '/sh' }, { label: 'Orders', to: '/sh/orders' }, { label: 'Order details' }]} />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <ItemImage desc={photos[0]} alt="" className="h-24 w-24 shrink-0 rounded-xl" localOnly />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black tracking-tight">{sale.title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fg-2">
            <SaleStatusBadge status={sale.status} />
            <span>
              Sold {dateTime(sale.soldAt)} · {VIA[sale.via]}
            </span>
            <span className="text-fg-3">· Order {sale.id.toUpperCase()}</span>
          </div>
          {L && (
            <Link to={`/itm/${L.id}`} className="link mt-1 inline-block text-sm">
              View listing
            </Link>
          )}
        </div>
      </div>

      {!broken && (
        <ol className="card grid grid-cols-4 gap-2 p-4" aria-label="Order progress">
          {steps.map((s, i) => (
            <li key={s.label} className="flex flex-col items-center gap-1 text-center">
              <div className="flex w-full items-center">
                <div className={cx('h-0.5 flex-1', i === 0 ? 'opacity-0' : steps[i].done ? 'bg-bb-teal-600' : 'bg-line')} />
                <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full border-2', s.done ? 'border-bb-teal bg-bb-teal-600 text-white' : 'border-line text-fg-3')}>
                  {s.done ? <Check size={15} strokeWidth={3} /> : i + 1}
                </span>
                <div className={cx('h-0.5 flex-1', i === steps.length - 1 ? 'opacity-0' : steps[i + 1].done ? 'bg-bb-teal-600' : 'bg-line')} />
              </div>
              <span className={cx('text-xs font-semibold', s.done ? 'text-fg' : 'text-fg-3')}>{s.label}</span>
              {s.at && <span className="text-[11px] text-fg-3">{ago(s.at, now)}</span>}
            </li>
          ))}
        </ol>
      )}

      {sale.status === 'awaiting_shipment' && (
        <section className={cx('rounded-2xl border p-5', left < 0 ? 'border-bb-red/40 bg-bb-red/5' : 'border-bb-orange/40 bg-bb-orange/5')}>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex-1">
              <h2 className="flex items-center gap-2 font-bold">
                <Clock size={17} /> {left < 0 ? 'Ship it now: you’re late!' : 'Ship this order'}
              </h2>
              <p className="text-sm text-fg-2">
                {left < 0
                  ? `The ship-by time passed ${timeLeft(-left)} ago. If you wait too long, the buyer cancels and leaves negative feedback.`
                  : `Ship within ${timeLeft(left)} to stay on time. The buyer is in ${sale.to.label}.`}
              </p>
            </div>
            <button className="btn-primary" onClick={() => setShip(true)}>
              <Printer size={16} /> Print label · {money(label)}
            </button>
          </div>
          {overstated && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" /> You listed this as <strong>{CONDITION_LABEL[sale.claimedCondition]}</strong>, but it’s really{' '}
              <strong>{CONDITION_LABEL[sale.trueCondition]}</strong>. The buyer will probably notice and open a “not as described” return.
            </p>
          )}
        </section>
      )}

      {sale.status === 'cancelled' && (
        <div className="flex items-start gap-2 rounded-2xl bg-bb-red/10 p-4 text-sm text-bb-red">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" /> This order was cancelled and the buyer was refunded. Fees were credited back.
        </div>
      )}

      {sale.status === 'lost' && (
        <div className="flex items-start gap-2 rounded-2xl bg-bb-red/10 p-4 text-sm text-bb-red" data-testid="sale-lost">
          <PackageX size={18} className="mt-0.5 shrink-0" /> {sale.carrier} lost this parcel in transit. It wasn’t insured, so the buyer was refunded {money(sale.price + sale.shipping)} and your final
          value fee was credited back. The label cost isn’t refunded.
        </div>
      )}
      {sale.insured && (sale.notified.includes('lost') || sale.notified.includes('damaged')) && (
        <div className="flex items-start gap-2 rounded-2xl bg-bb-green/10 p-4 text-sm text-bb-green" data-testid="sale-covered">
          <ShieldCheck size={18} className="mt-0.5 shrink-0" /> This parcel was {sale.notified.includes('lost') ? 'lost' : 'damaged'} in transit. Your shipping insurance refunded the buyer, so you
          keep the sale.
        </div>
      )}

      {c && (
        <Link to={`/case/${c.id}`} className="flex items-center gap-3 rounded-2xl border border-bb-red/30 bg-bb-red/5 p-4 text-sm hover:bg-bb-red/10">
          <ShieldAlert size={18} className="shrink-0 text-bb-red" />
          <span className="flex-1">
            <strong>Return request:</strong> {caseStatusLabel(c)}. Respond in time or BotBay may decide for the buyer.
          </span>
          <span className="link">View case</span>
        </Link>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          {plan && sale.shippedAt && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold">Tracking</h2>
                <button
                  className="inline-flex items-center gap-1.5 text-xs text-fg-2 hover:text-fg"
                  onClick={() => {
                    void navigator.clipboard?.writeText(sale.tracking).then(
                      () => toast('Tracking number copied', undefined, 'success'),
                      () => toast('Couldn’t copy', undefined, 'error'),
                    );
                  }}
                >
                  {sale.carrier} · <span className="font-mono">{sale.tracking}</span> <Copy size={12} />
                </button>
              </div>
              <TrackingMap plan={plan} now={now} delivered={!!sale.deliveredAt || now >= (sale.deliverAt ?? Infinity)} />
              <ol className="card divide-y divide-line">
                {plan.events
                  .filter((e) => e.t <= now)
                  .reverse()
                  .map((e, i) => (
                    <li key={i} className="flex gap-3 px-4 py-2.5 text-sm">
                      <span className="w-28 shrink-0 text-xs text-fg-3">{dateTime(e.t)}</span>
                      <span>
                        <span className="font-semibold">{e.status === 'processing' ? 'Label created' : e.title}</span>
                        <span className="block text-xs text-fg-3">{e.status === 'processing' ? 'You bought a shipping label. The buyer can now track the package.' : e.detail}</span>
                      </span>
                    </li>
                  ))}
              </ol>
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-3 font-bold">Item</h2>
            <dl className="grid grid-cols-[140px_1fr] gap-y-1.5 text-sm">
              <dt className="text-fg-3">Listed as</dt>
              <dd>{CONDITION_LABEL[sale.claimedCondition]}</dd>
              <dt className="text-fg-3">Actual condition</dt>
              <dd className={cx(overstated && 'font-semibold text-bb-orange')}>{CONDITION_LABEL[sale.trueCondition]}</dd>
              <dt className="text-fg-3">Ships from</dt>
              <dd>{sale.from.label}</dd>
              <dt className="text-fg-3">Ships to</dt>
              <dd>{sale.to.label}</dd>
              {sale.late && (
                <>
                  <dt className="text-fg-3">Shipping</dt>
                  <dd className="font-semibold text-bb-red">Shipped late (counts as a defect)</dd>
                </>
              )}
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-bold">Feedback</h2>
            <div className="space-y-3 text-sm">
              <div>
                <div className="text-xs font-semibold text-fg-3">From {bot?.handle ?? 'the buyer'}</div>
                {fbIn ? (
                  <div className="mt-1 flex items-start gap-2">
                    {fbIn.rating === 'positive' ? (
                      <ThumbsUp size={15} className="mt-0.5 text-bb-green" />
                    ) : fbIn.rating === 'negative' ? (
                      <ThumbsDown size={15} className="mt-0.5 text-bb-red" />
                    ) : (
                      <Minus size={15} className="mt-0.5 text-fg-3" />
                    )}
                    <div>
                      <div>{fbIn.comment}</div>
                      {fbIn.stars && <Stars value={(fbIn.stars.described + fbIn.stars.communication + fbIn.stars.shippingTime + fbIn.stars.shippingCost) / 4} size={12} />}
                    </div>
                  </div>
                ) : (
                  <p className="text-fg-3">
                    {sale.status === 'completed' && !sale.feedbackDueAt
                      ? 'The buyer didn’t leave feedback. Not every buyer does.'
                      : 'Not yet. Buyers usually leave feedback a little while after the item arrives.'}
                  </p>
                )}
              </div>
              <div>
                <div className="text-xs font-semibold text-fg-3">From you</div>
                {sale.feedbackLeft ? (
                  <p className="mt-1 flex items-center gap-1.5 text-bb-green">
                    <Check size={14} /> Positive feedback left
                  </p>
                ) : sale.status === 'completed' || sale.status === 'delivered' || sale.status === 'shipped' ? (
                  <button className="btn-secondary btn-sm mt-1" onClick={() => leaveBuyerFeedback(sale.id)}>
                    <Star size={14} /> Leave positive feedback
                  </button>
                ) : (
                  <p className="text-fg-3">Available once the order ships.</p>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-bold">Buyer</h2>
            <div className="flex items-center gap-3">
              <BotAvatar bot={bot} size={44} />
              <div className="min-w-0">
                <Link to={`/usr/${sale.buyerId}`} className="font-semibold hover:underline">
                  {bot?.handle ?? 'buyer'}
                </Link>
                <div className="text-xs text-fg-3">
                  {bot?.feedbackScore ?? 0} feedback · {bot?.positivePct ?? 0}% positive
                </div>
              </div>
            </div>
            <button className="btn-secondary btn-sm mt-3 w-full" onClick={() => setContact(true)}>
              <MessageSquare size={14} /> Message buyer
            </button>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-bold">Earnings</h2>
            <dl className="space-y-1 text-sm">
              <Row k="Item price" v={money(sale.price)} />
              {sale.coupon && <Row k={`Buyer used your coupon ${sale.coupon.code} (paid from the coupon money)`} v={`−${money(sale.coupon.off)}`} muted />}
              <Row k="Shipping charged" v={money(sale.shipping)} />
              <Row k="Buyer paid" v={money(sale.price + sale.shipping)} strong />
              <Row k="Final value fee (13%)" v={`−${money(sale.fvf)}`} muted />
              {sale.promoFee > 0 && <Row k="Promoted listing fee" v={`−${money(sale.promoFee)}`} muted />}
              {sale.donation && (
                <Row k={`Donation to ${charityById(sale.donation.charity)?.name ?? 'charity'} (${Math.round(sale.donation.pct * 100)}%)`} v={`−${money(sale.donation.amount)}`} muted />
              )}
              <Row k={sale.label ? 'Shipping label' : 'Shipping label (est.)'} v={`−${money(label)}`} muted />
              {paidIns > 0 && <Row k="Shipping insurance" v={`−${money(paidIns)}`} muted />}
              <div className="my-1 border-t border-line" />
              <Row k="You earn" v={money(sale.net - label - paidIns)} strong />
              {sale.volume && <p className="text-xs text-fg-3">Sold with your {Math.round(sale.volume.rate * 100)}% order discount, together with another item.</p>}
              {sale.donation && (
                <p className="flex items-start gap-1 text-xs text-pink-700 dark:text-pink-200">
                  <HandHeart size={12} className="mt-0.5 shrink-0" /> The final value fee was credited on the donated part.
                </p>
              )}
              {sale.invId && (
                <>
                  <Row k="You paid for it" v={`−${money(sale.costBasis)}`} muted />
                  <div className={cx('flex justify-between font-bold', profit >= 0 ? 'text-bb-green' : 'text-bb-red')}>
                    <dt>Profit</dt>
                    <dd className="tabular-nums">{money(profit)}</dd>
                  </div>
                </>
              )}
            </dl>
          </section>
        </aside>
      </div>

      <Modal
        open={ship}
        onClose={() => setShip(false)}
        title="Print label & ship"
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setShip(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                const r = shipSale(sale.id, { insure });
                if (!r.ok) toast('Couldn’t ship', r.error, 'error');
                setShip(false);
              }}
            >
              <Truck size={15} /> Buy label & ship · {money(label + (insure ? premium : 0))}
            </button>
          </>
        }
      >
        <div className="space-y-2 text-sm">
          <div className="rounded-xl border border-dashed border-line p-3 font-mono text-xs leading-relaxed">
            <div className="font-bold">BotPost · {getItem(sale.itemId).weight > 15 ? 'Freight' : 'Ground'}</div>
            <div>
              FROM: {useGame.getState().profile.username}, {sale.from.label}
            </div>
            <div>
              TO: {bot?.handle ?? 'buyer'}, {sale.to.label}
            </div>
            <div>WEIGHT: {getItem(sale.itemId).weight.toFixed(2)} kg</div>
          </div>
          <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line p-3">
            <input type="checkbox" className="mt-0.5" checked={insure} onChange={(e) => setInsure(e.target.checked)} />
            <span>
              <span className="font-semibold">Add shipping insurance · {money(premium)}</span>
              <span className="block text-xs text-fg-3">
                If the parcel is lost or arrives damaged, the insurer refunds the buyer (up to {money(sale.price + sale.shipping)}) and you keep the sale. Without it, you refund the buyer yourself.
                About 1 in 100 parcels has a problem; fragile items and international buyers more often.
              </span>
            </span>
          </label>
          <p className="text-xs text-fg-3">The label is paid from your balance. Pickup is instant.</p>
        </div>
      </Modal>
      {contact && <ContactModal botId={sale.buyerId} listingId={sale.listingId} open onClose={() => setContact(false)} subject={`Order: ${sale.title}`} />}
    </div>
  );
}

function Row({ k, v, strong, muted }: { k: string; v: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={cx('flex justify-between gap-3', strong && 'font-bold', muted && 'text-fg-2')}>
      <dt>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}
