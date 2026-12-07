import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Check, PackageOpen, MessageCircle, RotateCcw, Star, ShieldAlert, ShieldCheck, Truck, Clock, MapPin, Boxes } from 'lucide-react';
import { useGame, toast } from '../../store/game';
import { useNow } from '../../store/clock';
import { CONDITION_SHORT } from '../../catalog';
import { STATUS_LABEL, statusAt } from '../../shipping/shipping';
import { planRoute } from '../../shipping/route';
import { canOpenCase } from '../../returns/cases';
import { getBot } from '../../bots/botGen';
import { ItemImage } from '../components/ItemImage';
import { TrackingMap } from '../components/TrackingMap';
import { ContactModal } from '../components/ContactModal';
import { userHandle } from '../components/Avatar';
import { Breadcrumbs, EmptyState, AuthBadge } from '../components/ui';
import { purchaseCover } from '../purchasePhoto';
import { useTitle } from '../hooks';
import { money, cx, timeOfDay, timeLeft, dateTime } from '../format';

const STEPS = ['processing', 'shipped', 'in_transit', 'out_for_delivery', 'delivered'] as const;

export default function OrderPage() {
  const { id = '' } = useParams();
  const p = useGame((s) => s.purchases.find((x) => x.id === id));
  const order = useGame((s) => (p ? s.orders.find((o) => o.id === p.orderId) : undefined));
  const caseObj = useGame((s) => (p?.caseId ? s.cases.find((c) => c.id === p.caseId) : undefined));
  const now = useNow(250);
  const nav = useNavigate();
  const [copied, setCopied] = useState(false);
  const [contact, setContact] = useState(false);
  useTitle(p ? `Track: ${p.title}` : 'Order not found');
  const plan = useMemo(() => (p ? planRoute(p) : null), [p?.id, p?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p || !plan)
    return (
      <EmptyState
        page
        title="Order not found"
        body="It may have been from a previous save."
        action={
          <Link to="/my/purchases" className="btn-primary">
            Your purchases
          </Link>
        }
      />
    );

  const failed = p.status === 'auth_failed';
  const live = failed ? 'auth_failed' : statusAt(p.timeline, now);
  const delivered = live === 'delivered';
  const stepIdx = live === 'auth_center' ? 2 : Math.max(0, STEPS.indexOf(live as (typeof STEPS)[number]));
  const bot = getBot(p.sellerId);
  const remaining = p.timeline.delivered - now;
  const pctDone = Math.min(100, Math.max(0, ((now - p.timeline.placed) / (p.timeline.delivered - p.timeline.placed)) * 100));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(p.tracking);
    } catch {
      /* clipboard may be unavailable */
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <Breadcrumbs items={[{ label: 'My BotBay', to: '/my' }, { label: 'Purchases', to: '/my/purchases' }, { label: 'Track package' }]} />

      {/* ── status hero ── */}
      <section className="card overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
          <Link to={`/itm/${p.listingId}`} className="shrink-0" aria-label={`View the original listing: ${p.title}`}>
            <ItemImage desc={purchaseCover(p)} alt="" className="h-24 w-24 rounded-xl" />
          </Link>
          <div className="min-w-0 flex-1">
            <div className={cx('text-sm font-bold', failed ? 'text-bb-red' : delivered ? 'text-bb-green' : 'text-bb-teal')}>{STATUS_LABEL[live]}</div>
            <h1 className="mt-0.5 line-clamp-2 text-xl font-black tracking-tight">{p.title}</h1>
            <div className="mt-1 text-sm text-fg-2">
              {CONDITION_SHORT[p.condition]} · {money(p.price)} · Seller{' '}
              <Link to={`/usr/${p.sellerId}`} className="link">
                {userHandle(p.sellerId)}
              </Link>
              {p.auth && (
                <span className="ml-2 align-middle">
                  <AuthBadge small />
                </span>
              )}
            </div>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            {failed ? (
              <div className="text-sm font-semibold text-bb-red">Refunded {money(p.price + p.shipping)}</div>
            ) : delivered ? (
              <div>
                <div className="text-xs text-fg-3">Delivered</div>
                <div className="font-bold">{dateTime(p.timeline.delivered)}</div>
              </div>
            ) : (
              <div>
                <div className="text-xs text-fg-3">Arriving in</div>
                <div className="text-3xl font-black tabular-nums" aria-live="off">
                  {timeLeft(remaining)}
                </div>
                <div className="text-xs text-fg-3">ETA {timeOfDay(p.timeline.delivered)}</div>
              </div>
            )}
          </div>
        </div>
        {/* stepper */}
        {!failed && (
          <div className="border-t border-line px-5 py-4 sm:px-6">
            <ol className="relative grid grid-cols-5 text-center text-[11px] font-semibold sm:text-xs" aria-label="Shipping progress">
              <div className="absolute top-3 right-[10%] left-[10%] h-1 rounded-full bg-surface-3" aria-hidden />
              <div className="absolute top-3 left-[10%] h-1 rounded-full bg-bb-teal-600 transition-[width] duration-500" style={{ width: `${(Math.min(stepIdx, 4) / 4) * 80}%` }} aria-hidden />
              {STEPS.map((s, i) => (
                <li key={s} className="relative flex flex-col items-center gap-1.5" aria-current={i === stepIdx ? 'step' : undefined}>
                  <span
                    className={cx(
                      'grid h-7 w-7 place-items-center rounded-full border-2 transition',
                      i < stepIdx || delivered
                        ? 'border-bb-teal bg-bb-teal-600 text-white'
                        : i === stepIdx
                          ? 'border-bb-teal bg-surface text-bb-teal ring-4 ring-bb-teal/15'
                          : 'border-line bg-surface text-fg-3',
                    )}
                  >
                    {i < stepIdx || delivered ? <Check size={14} strokeWidth={3} /> : i + 1}
                  </span>
                  <span className={cx(i <= stepIdx ? 'text-fg' : 'text-fg-3')}>{s === 'in_transit' && live === 'auth_center' ? 'Authenticating' : STATUS_LABEL[s]}</span>
                </li>
              ))}
            </ol>
            <div className="sr-only">{Math.round(pctDone)}% of the way</div>
          </div>
        )}
        {failed && (
          <div className="flex items-start gap-3 border-t border-line bg-red-50 p-5 text-sm text-bb-red dark:bg-red-500/10">
            <ShieldAlert className="mt-0.5 shrink-0" size={20} />
            <div>
              <div className="font-bold">This item failed authentication.</div>
              <p className="mt-0.5 text-fg-2">
                Our authenticators determined it isn’t genuine, so it won’t be sent to you. You’ve been refunded {money(p.price + p.shipping)} under the Authenticity Guarantee. The seller has been
                penalized.
              </p>
            </div>
          </div>
        )}
        {delivered && !failed && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-bb-teal-50 p-5 dark:bg-bb-teal/10">
            <PackageOpen className="text-bb-teal" size={26} />
            <div className="min-w-0 flex-1">
              <div className="font-bold">{p.unboxed ? 'You’ve unboxed this item.' : '📦 Your package has arrived! Unbox it now.'}</div>
              <div className="text-sm text-fg-2">
                {p.unboxed ? (p.invId ? 'It’s in your inventory.' : 'Decide whether to keep it or open a return.') : 'Open it in 3D and inspect it before you decide to keep it.'}
              </div>
            </div>
            {!p.unboxed ? (
              <button className="btn-primary" onClick={() => nav(`/unbox/${p.id}`)}>
                <PackageOpen size={16} /> Unbox it now
              </button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Link to={`/unbox/${p.id}`} className="btn-secondary btn-sm">
                  Inspect again
                </Link>
                {p.invId && (
                  <Link to="/my/inventory" className="btn-primary btn-sm">
                    <Boxes size={14} /> Inventory
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <TrackingMap plan={plan} now={now} delivered={delivered} failed={failed} />

          {/* timeline */}
          <section className="card p-5 sm:p-6" aria-labelledby="h-tl">
            <h2 id="h-tl" className="mb-4 text-lg font-bold">
              Tracking history
            </h2>
            <ol className="relative space-y-0">
              {[...plan.events].reverse().map((e, i, arr) => {
                const done = now >= e.t && !(failed && e.t > (p.timeline.auth ?? 0));
                const current = done && (i === 0 || !(now >= arr[i - 1].t));
                return (
                  <li key={e.title + e.t} className="relative flex gap-4 pb-5 last:pb-0">
                    {i < arr.length - 1 && <span className={cx('absolute top-5 left-[9px] h-full w-0.5', done ? 'bg-bb-teal/40' : 'bg-line')} aria-hidden />}
                    <span
                      className={cx(
                        'relative z-[1] mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 text-white',
                        done ? 'border-bb-teal bg-bb-teal-600' : 'border-line bg-surface',
                      )}
                    >
                      {current && !delivered && <span className="absolute -inset-0.5 animate-ping rounded-full bg-bb-teal/40 motion-reduce:hidden" />}
                      {done && <Check size={11} strokeWidth={3.5} className="relative" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className={cx(done ? 'font-semibold' : 'font-medium text-fg-2', current && 'text-bb-teal')}>{e.title}</span>
                        <span className="text-xs text-fg-3 tabular-nums">{done ? timeOfDay(e.t) : `Expected ${timeOfDay(e.t)}`}</span>
                      </div>
                      <div className={cx('text-sm', done ? 'text-fg-2' : 'text-fg-3')}>{e.detail}</div>
                    </div>
                  </li>
                );
              })}
              {failed && (
                <li className="relative flex gap-4 pt-1">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-bb-red-600 text-white">
                    <ShieldAlert size={11} />
                  </span>
                  <div>
                    <div className="font-semibold text-bb-red">Failed authentication: refunded</div>
                    <div className="text-sm text-fg-2">The item will be returned to the seller.</div>
                  </div>
                </li>
              )}
            </ol>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="card space-y-3 p-5 text-sm">
            <div className="flex items-center gap-2 font-bold">
              <Truck size={16} className="text-bb-teal" /> {p.carrier}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2">
              <span className="truncate font-mono text-xs">{p.tracking}</span>
              <button className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-bb-teal" onClick={copy} aria-label="Copy tracking number">
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex items-start gap-2 text-fg-2">
              <MapPin size={14} className="mt-0.5 shrink-0" />
              <span>
                {p.from.label} → {p.to.label}
              </span>
            </div>
            <div className="flex items-start gap-2 text-fg-2">
              <Clock size={14} className="mt-0.5 shrink-0" /> Ordered {dateTime(p.timeline.placed)}
            </div>
            {p.auth && (
              <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" /> Authenticity Guarantee: this item stops at our authentication center for inspection before it’s delivered.
              </div>
            )}
          </div>

          <div className="card space-y-2 p-5">
            {bot && (
              <button className="btn-secondary w-full" onClick={() => setContact(true)}>
                <MessageCircle size={16} /> Contact seller
              </button>
            )}
            {delivered && canOpenCase(p) && (
              <Link to={`/return/${p.id}`} className="btn-secondary w-full">
                <RotateCcw size={16} /> Return or report a problem
              </Link>
            )}
            {caseObj && (
              <Link to={`/case/${caseObj.id}`} className="btn-secondary w-full">
                <RotateCcw size={16} /> View return case
              </Link>
            )}
            {delivered && !p.feedbackLeft && (
              <Link to={`/my/feedback?leave=${p.id}`} className="btn-ghost w-full">
                <Star size={16} /> Leave feedback
              </Link>
            )}
            {!delivered && !failed && (
              <button
                className="btn-ghost w-full text-fg-3"
                onClick={() => toast('Can’t cancel now', 'The seller has already started processing this order. You can return it after delivery if eligible.', 'info')}
              >
                Cancel order
              </button>
            )}
          </div>

          {order && (
            <div className="card space-y-1 p-5 text-sm">
              <div className="mb-1 font-bold">Order {order.number}</div>
              <div className="flex justify-between">
                <span className="text-fg-2">Item</span>
                <span>{money(p.price)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-fg-2">Shipping</span>
                <span>{p.shipping ? money(p.shipping) : 'Free'}</span>
              </div>
              {p.combined && (
                <div className="text-xs text-bb-green">
                  Shipped in one package with {p.combined.with - 1} other item{p.combined.with > 2 ? 's' : ''} from this seller
                  {p.combined.saved > 0 ? `: saved ${money(p.combined.saved)} on shipping` : ''}
                </div>
              )}
              <div className="pt-2 text-xs text-fg-3">
                Ship to {order.address.first} {order.address.last}, {order.address.city} · Card •••• {order.cardLast4}
              </div>
              <Link to={`/checkout/done/${order.id}`} className="link block pt-1 text-xs">
                View order confirmation
              </Link>
            </div>
          )}
        </aside>
      </div>
      {bot && <ContactModal botId={bot.id} open={contact} onClose={() => setContact(false)} subject={`About order: ${p.title}`} listingId={p.listingId} />}
    </div>
  );
}
