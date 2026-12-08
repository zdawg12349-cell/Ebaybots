import { Link } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { CalendarClock, Zap, Tag, HandCoins, LifeBuoy, AlertTriangle } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { PAY4_CAP, payLaterAvailable, payLaterLimit, payLaterOverdue, payLaterOwed, payNext, payOff } from '../../../checkout/payLater';
import { instantTotal } from '../../../sell/instantSell';
import { listableBlocker } from '../../../sell/sell';
import type { PayPlan } from '../../../store/types';
import { money, cx, timeLeft } from '../../format';

const NO_PLANS: PayPlan[] = [];

/** "Low on money?": the honest ways to get money, without anything free. */
export function MoneyHelp() {
  const wallet = useGame((s) => s.wallet);
  useGame((s) => s.inventory); // re-render when inventory changes
  const offers = useGame(useShallow((s) => s.botOffers.filter((o) => o.status === 'pending' && s.listings.some((l) => l.id === o.listingId && l.status === 'active'))));
  const stock = useGame((s) => s.inventory.filter((i) => !i.soldAt && !listableBlocker(i.id)).length);
  const inst = instantTotal();
  const avail = payLaterAvailable();
  const low = wallet < 50;
  return (
    <section className={cx('card p-5', low && 'ring-2 ring-bb-orange')} data-testid="money-help">
      <h2 className="mb-1 flex items-center gap-2 font-bold">
        <LifeBuoy size={18} className="text-bb-orange" /> {low ? 'Low on money? Here’s how to get some' : 'Need money for a purchase?'}
      </h2>
      <p className="mb-4 text-sm text-fg-2">There’s no free money on BotBay, but there’s always a way: sell what you have, quickly or for the best price, or split a purchase into payments.</p>
      <ul className="grid gap-3 sm:grid-cols-2">
        <li className="rounded-xl bg-surface-2 p-3">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Tag size={15} className="text-bb-teal" /> List your items (best price)
          </div>
          <p className="mt-1 text-xs text-fg-2">
            {stock ? `${stock} item${stock === 1 ? '' : 's'} in your inventory ready to list. Price a little under the market to sell fast.` : 'Nothing waiting to be listed right now.'}
          </p>
          {stock > 0 && (
            <Link to="/sell" className="link mt-1 inline-block text-xs font-semibold">
              Sell an item →
            </Link>
          )}
        </li>
        <li className="rounded-xl bg-surface-2 p-3">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <Zap size={15} className="text-bb-orange" /> Instant Sell (money now)
          </div>
          <p className="mt-1 text-xs text-fg-2" data-testid="instant-total">
            {inst.count
              ? `BotBay would buy ${inst.count} of your items right now for ${money(inst.amount)} in total. It pays 35–50% of what they’re worth, so it’s the fast way, not the best price.`
              : 'Nothing BotBay can buy right now (listed items, fakes and empty boxes don’t count).'}
          </p>
          {inst.count > 0 && (
            <Link to="/my/inventory" className="link mt-1 inline-block text-xs font-semibold">
              Choose items in your inventory →
            </Link>
          )}
        </li>
        <li className="rounded-xl bg-surface-2 p-3">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <HandCoins size={15} className="text-bb-green" /> Offers waiting for you
          </div>
          <p className="mt-1 text-xs text-fg-2">
            {offers.length
              ? `${offers.length} offer${offers.length === 1 ? '' : 's'} worth ${money(offers.reduce((a, o) => a + o.amount, 0))} on your listings. Accepting or countering turns them into money.`
              : 'No offers waiting. Turn on “Allow offers” when you list to get some.'}
          </p>
          {offers.length > 0 && (
            <Link to="/sh/offers" className="link mt-1 inline-block text-xs font-semibold">
              Review offers →
            </Link>
          )}
        </li>
        <li className="rounded-xl bg-surface-2 p-3">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            <CalendarClock size={15} className="text-bb-violet" /> Pay in 4 at checkout
          </div>
          <p className="mt-1 text-xs text-fg-2">
            Pay a quarter now and the rest in 3 hourly payments, no interest. {money(avail)} of your {money(payLaterLimit())} limit is available; it grows (up to {money(PAY4_CAP)}) as you sell and pay
            on time.
          </p>
        </li>
      </ul>
    </section>
  );
}

/** The player's Pay in 4 plans, with "pay early" buttons. */
export function PayPlans() {
  const plans = useGame((s) => s.payPlans) ?? NO_PLANS;
  const wallet = useGame((s) => s.wallet);
  const now = useNow(15000);
  const open = plans.filter((p) => p.status !== 'paid');
  if (!plans.length) return null;
  const overdue = payLaterOverdue(now);
  return (
    <section className="card p-5" data-testid="pay-plans">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold">
          <CalendarClock size={18} className="text-bb-violet" /> Pay in 4
        </h2>
        <span className="text-sm text-fg-2">
          Still to pay: <strong className="text-fg">{money(payLaterOwed())}</strong> · limit {money(payLaterLimit())}
        </span>
      </div>
      {overdue > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-bb-red dark:bg-red-500/10" role="alert">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {money(overdue)} is overdue. It’s taken from your balance as soon as you have it (sales pay it first), and you can’t buy anything
          until it’s paid.
        </div>
      )}
      {open.length === 0 && <p className="text-sm text-fg-3">All paid up. Nice!</p>}
      <ul className="space-y-3">
        {open.map((p) => {
          const left = p.installments.reduce((a, i) => a + Math.max(0, i.amount - i.paid) + Math.max(0, (i.fee ?? 0) - (i.feePaid ?? 0)), 0);
          return (
            <li key={p.id} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  Order <strong className="font-mono">{p.orderNumber}</strong> · {money(p.total)}
                </span>
                <span className={cx('badge', p.status === 'overdue' ? 'bg-red-100 text-bb-red dark:bg-red-500/15' : 'bg-surface-2 text-fg-2')}>{p.status === 'overdue' ? 'Overdue' : 'On track'}</span>
              </div>
              <ol className="mt-2 grid grid-cols-4 gap-2 text-center text-xs">
                {p.installments.map((i, k) => {
                  const done = i.amount - i.paid <= 0.005 && (i.fee ?? 0) - (i.feePaid ?? 0) <= 0.005;
                  return (
                    <li
                      key={k}
                      className={cx(
                        'rounded-lg p-1.5',
                        done ? 'bg-bb-teal-50 text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal' : i.late ? 'bg-red-50 text-bb-red dark:bg-red-500/10' : 'bg-surface-2',
                      )}
                    >
                      <div className="font-bold tabular-nums">{money(i.amount)}</div>
                      <div>{done ? 'Paid' : i.late ? `Late${i.fee ? ` +${money(i.fee)}` : ''}` : i.due <= now ? 'Due now' : `in ${timeLeft(i.due - now)}`}</div>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    const r = payNext(p.id);
                    toast(r.ok ? 'Payment made' : (r.error ?? 'Couldn’t pay'), undefined, r.ok ? 'success' : 'error');
                  }}
                >
                  Pay next payment now
                </button>
                <button
                  className="btn-secondary btn-sm"
                  disabled={wallet + 1e-6 < left}
                  onClick={() => {
                    const r = payOff(p.id);
                    toast(r.ok ? 'Plan paid off' : (r.error ?? 'Couldn’t pay'), undefined, r.ok ? 'success' : 'error');
                  }}
                >
                  Pay off {money(left)}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
