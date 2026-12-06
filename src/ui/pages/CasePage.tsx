import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ShieldCheck, Truck, Clock, Check, X, Scale, HandCoins, RotateCcw, Printer, CircleCheck, CircleX } from 'lucide-react';
import { useGame, toast } from '../../store/game';
import { useNow } from '../../store/clock';
import { escalateCase, acceptPartialRefund, shipReturn, closeCaseByBuyer, sellerAcceptReturn, sellerOfferPartial, sellerEscalate } from '../../returns/cases';
import { caseStatusLabel, caseOutcomeForMe, caseRefunded } from '../../returns/labels';
import { CASE_REASON_LABEL, type Case } from '../../store/types';
import { getBot } from '../../bots/botGen';
import { ME } from '../../sim/auction';
import { purchaseCover } from '../purchasePhoto';
import { coverPhoto, stockDesc } from '../../images/photos';
import { ItemImage } from '../components/ItemImage';
import { BotAvatar, MyAvatar } from '../components/Avatar';
import { Breadcrumbs, EmptyState, Modal, Field } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx, dateTime, timeLeft } from '../format';

export default function CasePage() {
  const { id } = useParams();
  const now = useNow(1000);
  const c = useGame((s) => s.cases.find((x) => x.id === id));
  const purchase = useGame((s) => (c?.purchaseId ? s.purchases.find((p) => p.id === c.purchaseId) : undefined));
  const sale = useGame((s) => (c?.saleId ? s.sales.find((x) => x.id === c.saleId) : undefined));
  const listing = useGame((s) => (sale ? s.listings.find((l) => l.id === sale.listingId) : undefined));
  const [partial, setPartial] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  useTitle(c ? `Case ${c.id.toUpperCase()}` : 'Case');

  if (!c)
    return (
      <EmptyState
        page
        title="Case not found"
        action={
          <Link to="/my/returns" className="btn-primary">
            Returns & cases
          </Link>
        }
      />
    );
  const buyer = c.role === 'buyer';
  const bot = getBot(c.counterpartyId);
  const title = purchase?.title ?? sale?.title ?? 'Item';
  const total = purchase ? purchase.price + purchase.shipping : sale ? sale.price + sale.shipping : 0;
  const closed = c.status.startsWith('closed');
  const won = caseOutcomeForMe(c);
  const refunded = caseRefunded(c);
  const img = purchase ? purchaseCover(purchase) : listing ? coverPhoto(listing) : stockDesc(sale?.itemId ?? 0);
  const itemLink = purchase ? `/order/${purchase.id}` : sale ? `/sale/${sale.id}` : '/my/returns';
  const left = Math.max(0, c.nextAt - now);

  const steps = buildSteps(c);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Breadcrumbs items={[{ label: 'My BotBay', to: '/my' }, { label: 'Returns & cases', to: '/my/returns' }, { label: `Case ${c.id.toUpperCase()}` }]} />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <Link to={itemLink} className="shrink-0">
          <ItemImage desc={img} alt="" className="h-20 w-20 rounded-xl" localOnly />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold tracking-wide text-fg-3 uppercase">{buyer ? 'Your return request' : `Return request from ${bot?.handle ?? 'buyer'}`}</div>
          <h1 className="text-2xl font-black tracking-tight">{title}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fg-2">
            <span className={cx('badge', !closed ? 'bg-bb-orange/15 text-bb-orange' : won ? 'bg-bb-green/15 text-bb-green' : 'bg-surface-3 text-fg-2')}>{caseStatusLabel(c)}</span>
            <span>{CASE_REASON_LABEL[c.reason]}</span>
            <span className="text-fg-3">· opened {dateTime(c.createdAt)}</span>
          </div>
        </div>
      </div>

      <ol className="card flex flex-wrap gap-y-3 p-4" aria-label="Case progress">
        {steps.map((s, i) => (
          <li key={s.label} className="flex min-w-28 flex-1 items-center gap-2">
            <span
              className={cx(
                'grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold',
                s.state === 'done'
                  ? 'border-bb-teal bg-bb-teal-600 text-white'
                  : s.state === 'current'
                    ? 'border-bb-orange text-bb-orange'
                    : s.state === 'fail'
                      ? 'border-bb-red bg-bb-red-600 text-white'
                      : 'border-line text-fg-3',
              )}
            >
              {s.state === 'done' ? <Check size={14} strokeWidth={3} /> : s.state === 'fail' ? <X size={14} strokeWidth={3} /> : i + 1}
            </span>
            <span className={cx('text-xs font-semibold', s.state === 'todo' ? 'text-fg-3' : 'text-fg')}>{s.label}</span>
            {i < steps.length - 1 && <span className={cx('mx-1 hidden h-0.5 flex-1 sm:block', s.state === 'done' ? 'bg-bb-teal-600' : 'bg-line')} />}
          </li>
        ))}
      </ol>

      {closed && (
        <section className={cx('flex items-start gap-3 rounded-2xl p-5', won ? 'bg-bb-green/10' : won === false ? 'bg-bb-red/10' : 'bg-surface-2')}>
          {won ? (
            <CircleCheck size={22} className="shrink-0 text-bb-green" />
          ) : won === false ? (
            <CircleX size={22} className="shrink-0 text-bb-red" />
          ) : (
            <Scale size={22} className="shrink-0 text-fg-2" />
          )}
          <div className="text-sm">
            <div className="text-base font-bold">{closedHeadline(c, refunded)}</div>
            {c.decision && <p className="mt-0.5 text-fg-2">{c.decision.note}</p>}
          </div>
        </section>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card p-5">
          <h2 className="mb-4 font-bold">Activity</h2>
          <ol className="space-y-4">
            {c.messages.map((m, i) => {
              const mine = m.from === ME;
              const isBotBay = m.from === 'botbay';
              return (
                <li key={i} className={cx('flex gap-3', mine && 'flex-row-reverse')}>
                  {isBotBay ? (
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-bb-violet-600 text-white">
                      <ShieldCheck size={17} />
                    </span>
                  ) : mine ? (
                    <MyAvatar size={36} />
                  ) : (
                    <BotAvatar bot={getBot(m.from)} size={36} />
                  )}
                  <div className={cx('max-w-[80%] min-w-0', mine && 'text-right')}>
                    <div className="text-xs text-fg-3">
                      <span className="font-semibold text-fg-2">{isBotBay ? 'BotBay Guarantee' : mine ? 'You' : (getBot(m.from)?.handle ?? 'member')}</span> · {dateTime(m.t)}
                    </div>
                    <div
                      className={cx(
                        'mt-1 inline-block rounded-2xl px-3.5 py-2 text-left text-sm whitespace-pre-line',
                        isBotBay ? 'border border-bb-violet/30 bg-bb-violet/5' : mine ? 'bg-bb-teal-600 text-white' : 'bg-surface-2',
                      )}
                    >
                      {m.text}
                    </div>
                  </div>
                </li>
              );
            })}
            {c.screenshotId && (
              <li className="flex flex-row-reverse gap-3">
                <span className="w-9 shrink-0" />
                <div className="text-right">
                  <div className="text-xs text-fg-3">Photo you attached</div>
                  <ItemImage desc={{ kind: 'upload', id: c.screenshotId }} alt="Evidence photo" className="mt-1 ml-auto h-36 w-36 rounded-xl" localOnly />
                </div>
              </li>
            )}
          </ol>
        </section>

        <aside className="space-y-4">
          {!closed && (
            <section className="card space-y-3 p-5">
              <h2 className="font-bold">What’s next</h2>
              {buyer ? (
                <BuyerActions c={c} left={left} now={now} onClose={() => setConfirmClose(true)} />
              ) : (
                <SellerActions c={c} left={left} now={now} total={total} onPartial={() => setPartial(true)} />
              )}
            </section>
          )}
          <section className="card space-y-1.5 p-5 text-sm">
            <h2 className="mb-2 font-bold">Details</h2>
            <div className="flex justify-between">
              <span className="text-fg-2">{buyer ? 'You paid' : 'Buyer paid'}</span>
              <span className="tabular-nums">{money(total)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-2">{buyer ? 'Seller' : 'Buyer'}</span>
              <Link to={`/usr/${c.counterpartyId}`} className="link">
                {bot?.handle ?? 'member'}
              </Link>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-2">Case</span>
              <span className="font-mono text-xs">{c.id.toUpperCase()}</span>
            </div>
            {refunded > 0 && (
              <div className="flex justify-between font-semibold">
                <span>Refunded</span>
                <span className={cx('tabular-nums', buyer ? 'text-bb-green' : 'text-bb-red')}>
                  {buyer ? '+' : '−'}
                  {money(refunded)}
                </span>
              </div>
            )}
            <Link to={itemLink} className="link block pt-2 text-xs">
              {buyer ? 'View order & tracking' : 'View sale details'}
            </Link>
          </section>
          <section className="rounded-2xl bg-bb-violet/5 p-4 text-xs text-fg-2">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-fg">
              <ShieldCheck size={14} className="text-bb-violet" /> How the Guarantee decides
            </div>
            BotBay compares the item with the listing: condition, what’s included, whether it works and whether it’s genuine. The side that told the truth wins.{' '}
            <Link to="/help/guarantee" className="link">
              Learn more
            </Link>
          </section>
        </aside>
      </div>

      {partial && <PartialModal c={c} total={total} onClose={() => setPartial(false)} />}
      <Modal
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="Close this return request?"
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setConfirmClose(false)}>
              Keep it open
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                closeCaseByBuyer(c.id);
                setConfirmClose(false);
                toast('Return request closed');
              }}
            >
              Close request
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-2">You’ll keep the item and won’t get a refund. You can open a new return later if something else comes up.</p>
      </Modal>
    </div>
  );
}

function BuyerActions({ c, left, now, onClose }: { c: Case; left: number; now: number; onClose: () => void }) {
  const bot = getBot(c.counterpartyId);
  switch (c.status) {
    case 'open':
      return (
        <>
          <Wait icon={<Clock size={15} />} text={`${bot?.handle ?? 'The seller'} usually replies within ${timeLeft(Math.max(left, 1000))}.`} />
          <button className="btn-secondary w-full" onClick={() => escalateCase(c.id)}>
            <Scale size={15} /> Ask BotBay to step in
          </button>
          <button className="btn-ghost btn-sm w-full text-fg-3" onClick={onClose}>
            Close request
          </button>
        </>
      );
    case 'seller_responded':
      return c.sellerStance === 'partial' ? (
        <>
          <p className="text-sm text-fg-2">
            The seller offered <strong>{money(c.refundAmount)}</strong> back if you keep the item.
          </p>
          <button
            className="btn-primary w-full"
            onClick={() => {
              acceptPartialRefund(c.id);
              toast('Partial refund accepted', `${money(c.refundAmount)} added to your balance.`, 'success');
            }}
          >
            <HandCoins size={15} /> Accept {money(c.refundAmount)}
          </button>
          <button className="btn-secondary w-full" onClick={() => escalateCase(c.id)}>
            <Scale size={15} /> Decline &amp; ask BotBay
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-fg-2">The seller declined your return.</p>
          <button className="btn-primary w-full" onClick={() => escalateCase(c.id)}>
            <Scale size={15} /> Ask BotBay to step in
          </button>
          <Wait icon={<Clock size={15} />} text={`If you do nothing, BotBay steps in automatically in ${timeLeft(left)}.`} />
          <button className="btn-ghost btn-sm w-full text-fg-3" onClick={onClose}>
            Close request
          </button>
        </>
      );
    case 'escalated':
      return <Wait icon={<Scale size={15} />} text={`A BotBay specialist is reviewing your case. Decision in about ${timeLeft(Math.max(left, 1000))}.`} spin />;
    case 'awaiting_return':
      return (
        <>
          <p className="text-sm text-fg-2">
            Ship the item back with the prepaid label. You’ll get <strong>{money(c.refundAmount)}</strong> when it’s delivered.
          </p>
          <button
            className="btn-primary w-full"
            onClick={() => {
              shipReturn(c.id);
              toast('Return shipped', 'Your refund is issued when it’s delivered.', 'success');
            }}
          >
            <Printer size={15} /> Print label &amp; ship return
          </button>
        </>
      );
    case 'return_shipped':
      return <ReturnTransit c={c} now={now} note={`Refund of ${money(c.refundAmount)} when it arrives.`} />;
    default:
      return null;
  }
}

function SellerActions({ c, left, now, total, onPartial }: { c: Case; left: number; now: number; total: number; onPartial: () => void }) {
  switch (c.status) {
    case 'open':
      return (
        <>
          <Wait icon={<Clock size={15} />} text={`Respond within ${timeLeft(left)} or BotBay will step in.`} urgent={left < 3 * 60000} />
          <button
            className="btn-primary w-full"
            onClick={() => {
              sellerAcceptReturn(c.id);
              toast('Return accepted', `The buyer will ship it back. You’ll refund ${money(total)} when it arrives.`, 'success');
            }}
          >
            <RotateCcw size={15} /> Accept return · refund {money(total)}
          </button>
          <button className="btn-secondary w-full" onClick={onPartial}>
            <HandCoins size={15} /> Offer a partial refund
          </button>
          <button className="btn-ghost w-full" onClick={() => sellerEscalate(c.id)}>
            <Scale size={15} /> Ask BotBay to review
          </button>
        </>
      );
    case 'seller_responded':
      return <Wait icon={<Clock size={15} />} text={`You offered ${money(c.refundAmount)}. Waiting for the buyer to answer.`} spin />;
    case 'escalated':
      return <Wait icon={<Scale size={15} />} text={`A BotBay specialist is reviewing your listing and the buyer’s claim. Decision in about ${timeLeft(Math.max(left, 1000))}.`} spin />;
    case 'awaiting_return':
      return <Wait icon={<Truck size={15} />} text="The buyer is shipping the item back. You’ll refund them when it arrives." />;
    case 'return_shipped':
      return <ReturnTransit c={c} now={now} note={`${money(c.refundAmount)} will be refunded to the buyer on delivery, and the item goes back to your inventory.`} />;
    default:
      return null;
  }
}

function ReturnTransit({ c, now, note }: { c: Case; now: number; note: string }) {
  const lb = c.returnLabel;
  const span = lb?.deliverAt && lb.shippedAt ? lb.deliverAt - lb.shippedAt : 1;
  const done = lb?.deliverAt && lb.shippedAt ? Math.min(1, (now - lb.shippedAt) / span) : 0;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <Truck size={15} className="text-bb-teal" /> Return in transit
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={Math.round(done * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-bb-teal-600 transition-all duration-1000" style={{ width: `${done * 100}%` }} />
      </div>
      <div className="text-xs text-fg-3">{lb?.deliverAt ? `Arrives in ${timeLeft(Math.max(0, lb.deliverAt - now))}` : ''}</div>
      <p className="text-sm text-fg-2">{note}</p>
    </div>
  );
}

function Wait({ icon, text, spin, urgent }: { icon: React.ReactNode; text: string; spin?: boolean; urgent?: boolean }) {
  return (
    <div className={cx('flex items-start gap-2 rounded-xl p-3 text-sm', urgent ? 'bg-bb-red/10 text-bb-red' : 'bg-surface-2 text-fg-2')}>
      <span className={cx('mt-0.5 shrink-0', spin && 'motion-safe:animate-pulse')}>{icon}</span>
      <span>{text}</span>
    </div>
  );
}

function PartialModal({ c, total, onClose }: { c: Case; total: number; onClose: () => void }) {
  const [v, setV] = useState(String(Math.round(total * 0.3 * 100) / 100));
  const [err, setErr] = useState('');
  const send = () => {
    const r = sellerOfferPartial(c.id, Number(v));
    if (!r.ok) return setErr(r.error ?? 'Invalid');
    toast('Partial refund offered', 'The buyer will reply shortly.', 'success');
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Offer a partial refund"
      size="sm"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={send}>
            Send offer
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-fg-2">The buyer keeps the item and you refund part of the {money(total)} they paid. If it’s too little for what’s wrong, they’ll escalate.</p>
      <div className="mb-3 flex gap-1.5">
        {[0.15, 0.3, 0.5].map((f) => (
          <button key={f} className="chip text-xs" onClick={() => (setV(String(Math.round(total * f * 100) / 100)), setErr(''))}>
            {Math.round(f * 100)}% · {money(total * f)}
          </button>
        ))}
      </div>
      <Field label="Refund amount" htmlFor="partial-in" error={err}>
        <input
          id="partial-in"
          data-autofocus
          className="input tabular-nums"
          inputMode="decimal"
          value={v}
          onChange={(e) => (setV(e.target.value.replace(/[^0-9.]/g, '')), setErr(''))}
          onKeyDown={(e) => e.key === 'Enter' && send()}
        />
      </Field>
    </Modal>
  );
}

type Step = { label: string; state: 'done' | 'current' | 'todo' | 'fail' };

function buildSteps(c: Case): Step[] {
  const order = ['open', 'seller_responded', 'escalated', 'awaiting_return', 'return_shipped'];
  const at = (s: string) => order.indexOf(s);
  const cur = c.status;
  const escalated = c.messages.some((m) => m.from === 'botbay') || cur === 'escalated' || !!c.decision;
  const needsReturn = cur === 'awaiting_return' || cur === 'return_shipped' || !!c.returnLabel;
  const steps: Step[] = [{ label: 'Opened', state: 'done' }];
  const responded = c.messages.some((m) => (c.role === 'buyer' ? m.from === c.counterpartyId : m.from === ME)) || c.sellerStance !== undefined;
  steps.push({ label: c.role === 'buyer' ? 'Seller response' : 'Your response', state: responded ? 'done' : cur === 'open' ? 'current' : 'done' });
  if (escalated) steps.push({ label: 'BotBay review', state: c.decision || at(cur) > at('escalated') || cur.startsWith('closed') ? 'done' : 'current' });
  if (needsReturn) steps.push({ label: 'Item returned', state: c.returnLabel?.delivered ? 'done' : cur === 'awaiting_return' || cur === 'return_shipped' ? 'current' : 'todo' });
  const closed = cur.startsWith('closed');
  const lost = closed && caseOutcomeForMe(c) === false;
  steps.push({ label: closed ? (cur === 'closed_denied' ? 'Denied' : cur === 'closed_refunded' ? 'Refunded' : 'Closed') : 'Resolved', state: closed ? (lost ? 'fail' : 'done') : 'todo' });
  return steps;
}

function closedHeadline(c: Case, refunded: number): string {
  const buyer = c.role === 'buyer';
  if (c.status === 'closed_refunded') return buyer ? `You were refunded ${money(refunded)}` : `The buyer was refunded ${money(refunded)}`;
  if (c.status === 'closed_denied') return buyer ? 'BotBay sided with the seller' : 'BotBay sided with you: you keep the payment';
  if (refunded > 0) return buyer ? `You kept the item and got ${money(refunded)} back` : `The buyer kept the item; you refunded ${money(refunded)}`;
  return buyer ? 'You closed this request' : 'The request was closed';
}
