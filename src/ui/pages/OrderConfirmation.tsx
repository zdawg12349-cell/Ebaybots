import { Link, useParams } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { Truck, MapPin, CreditCard, Mail, ShieldCheck, CalendarClock } from 'lucide-react';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import { CONDITION_SHORT } from '../../catalog';
import { userHandle } from '../components/Avatar';
import { ItemImage } from '../components/ItemImage';
import { SuccessCheck } from '../components/Confetti';
import { EmptyState, AuthBadge } from '../components/ui';
import { purchaseCover } from '../purchasePhoto';
import { STATUS_LABEL, liveStatus } from '../../shipping/shipping';
import { charityById } from '../../sell/charity';
import { DELIVERY_LABEL } from '../../shipping/delivery';
import { useTitle } from '../hooks';
import { money, dateTime, maskEmail, timeLeft } from '../format';

export default function OrderConfirmation() {
  const { orderId = '' } = useParams();
  const order = useGame((s) => s.orders.find((o) => o.id === orderId));
  const purchases = useGame(useShallow((s) => s.purchases.filter((p) => p.orderId === orderId)));
  const plan = useGame((s) => (order?.payPlan ? (s.payPlans ?? []).find((p) => p.id === order.payPlan) : undefined));
  const now = useNow(1000);
  useTitle(order ? `Order ${order.number} confirmed` : 'Order not found');
  if (!order)
    return (
      <EmptyState
        page
        title="Order not found"
        action={
          <Link to="/my/purchases" className="btn-primary">
            Your purchases
          </Link>
        }
      />
    );
  const eta = Math.max(...purchases.map((p) => p.timeline.delivered));
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="card flex flex-col items-center gap-3 p-8 text-center">
        <SuccessCheck size={72} />
        <h1 className="text-2xl font-black tracking-tight">Thanks, your order is confirmed</h1>
        <p className="text-sm text-fg-2">
          Order number <strong className="font-mono text-fg">{order.number}</strong> · placed {dateTime(order.createdAt)}
        </p>
        <p className="flex items-center gap-1.5 text-sm text-fg-2">
          <Mail size={14} /> A (pretend) confirmation was sent to {maskEmail(order.address.email)}. Real emails are never sent.
        </p>
        <div className="mt-2 rounded-xl bg-bb-teal-50 px-4 py-2 text-sm font-semibold text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal">
          {eta > now ? `Estimated delivery in ${timeLeft(eta - now)}` : 'Delivered!'}
        </div>
      </section>

      <section className="card divide-y divide-line">
        {purchases.map((p) => {
          const st = liveStatus(p, now);
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-4 p-5">
              <ItemImage desc={purchaseCover(p)} alt="" localOnly className="h-20 w-20 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-sm font-medium">{p.title}</div>
                <div className="text-xs text-fg-3">
                  {CONDITION_SHORT[p.condition]} · Seller: {userHandle(p.sellerId)} · {money(p.price)}
                  {p.shipping ? ` + ${money(p.shipping)} shipping` : ' · Free shipping'}
                  {p.combined && ` (combined: saved ${money(p.combined.saved)})`}
                  {p.volume && ` · volume discount ${Math.round(p.volume.rate * 100)}% (saved ${money(p.volume.saved)})`}
                  {p.coupon && ` · coupon ${p.coupon.code} (saved ${money(p.coupon.saved)})`}
                  {p.delivery && p.delivery !== 'standard' && ` · ${DELIVERY_LABEL[p.delivery]}`}
                  {p.pickup && ` · ${p.pickup.place}, ${p.pickup.km} km`}
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs">
                  <span className="font-semibold text-bb-teal">{STATUS_LABEL[st]}</span>
                  <span className="text-fg-3">{p.pickup ? 'Collect it from the seller once it’s ready' : `${p.carrier} · ${p.tracking}`}</span>
                  {p.auth && <AuthBadge small />}
                </div>
              </div>
              <Link to={`/order/${p.id}`} className="btn-primary btn-sm">
                <Truck size={14} /> Track package
              </Link>
            </div>
          );
        })}
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4 text-sm">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-fg-3">
            <MapPin size={13} /> Shipping to
          </div>
          <div>
            {order.address.first} {order.address.last}
          </div>
          <div className="text-fg-2">{order.address.street}</div>
          <div className="text-fg-2">
            {order.address.city}, {order.address.region} {order.address.zip}
          </div>
          <div className="text-fg-2">{order.address.country}</div>
        </div>
        <div className="card p-4 text-sm">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-fg-3">
            <CreditCard size={13} /> Paid with
          </div>
          <div>Card •••• {order.cardLast4} (simulated)</div>
          <div className="text-fg-2">Charged to BotBay balance</div>
          {order.botbucksUsed > 0 && <div className="text-bb-green">{money(order.botbucksUsed)} BotBucks applied</div>}
        </div>
        <div className="card space-y-1 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-fg-2">Subtotal</span>
            <span>{money(order.subtotal)}</span>
          </div>
          {!!order.couponSaved && (
            <div className="flex justify-between text-bb-green">
              <span>Coupons</span>
              <span>−{money(order.couponSaved)}</span>
            </div>
          )}
          {!!order.volumeSaved && (
            <div className="flex justify-between text-bb-green">
              <span>Volume discount</span>
              <span>−{money(order.volumeSaved)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-fg-2">Shipping</span>
            <span>{order.shipping ? money(order.shipping) : 'Free'}</span>
          </div>
          {!!order.speedFees && (
            <div className="flex justify-between text-xs text-fg-3">
              <span>incl. faster shipping</span>
              <span>{money(order.speedFees)}</span>
            </div>
          )}
          {!!order.combinedSaved && (
            <div className="flex justify-between text-bb-green">
              <span>Combined shipping saved</span>
              <span>−{money(order.combinedSaved)}</span>
            </div>
          )}
          {order.botbucksUsed > 0 && (
            <div className="flex justify-between text-bb-green">
              <span>BotBucks</span>
              <span>−{money(order.botbucksUsed)}</span>
            </div>
          )}
          {order.donation && (
            <div className="flex justify-between text-pink-700 dark:text-pink-300" data-testid="order-donation">
              <span>Donation to {charityById(order.donation.charity)?.name ?? 'charity'}</span>
              <span>+{money(order.donation.amount)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-line pt-1 font-bold">
            <span>Total</span>
            <span>{money(order.total - order.botbucksUsed + (order.donation?.amount ?? 0))}</span>
          </div>
          {plan && (
            <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-surface-2 p-2 text-xs text-fg-2" data-testid="order-pay4">
              <CalendarClock size={13} className="mt-0.5 shrink-0 text-bb-violet" />
              <span>
                Pay in 4: {money(plan.installments[0].amount)} paid today, then 3 payments of {money(plan.installments[1].amount)}, one an hour, from your balance.{' '}
                <Link to="/my/wallet" className="link">
                  See your plan
                </Link>
              </span>
            </div>
          )}
        </div>
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/my/purchases" className="btn-secondary">
          View all purchases
        </Link>
        <Link to="/" className="btn-primary">
          Continue shopping
        </Link>
      </div>
      <p className="flex items-center justify-center gap-1.5 text-xs text-fg-3">
        <ShieldCheck size={13} className="text-bb-teal" /> You’ll get a notification at every step. When it arrives, unbox it in 3D.
      </p>
    </div>
  );
}
