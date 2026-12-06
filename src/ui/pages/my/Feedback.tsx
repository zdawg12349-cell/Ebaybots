import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { Star, ThumbsUp, ThumbsDown, Minus } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { leaveSellerFeedback } from '../../../inventory/inventory';
import { leaveBuyerFeedback } from '../../../sell/sell';
import { ME } from '../../../sim/auction';
import { feedbackTally } from '../../../sim/market';
import { ItemImage } from '../../components/ItemImage';
import { userHandle } from '../../components/Avatar';
import { Tabs, StarInput, EmptyState, Field } from '../../components/ui';
import { purchaseCover } from '../../purchasePhoto';
import { cx, ago, money } from '../../format';
import { TabHeader } from './MyBotBay';
import type { FeedbackEntry, Purchase } from '../../../store/types';

type T = 'leave' | 'received' | 'left';
type As = 'all' | 'seller' | 'buyer';

export default function Feedback() {
  const [params, setParams] = useSearchParams();
  const leaveId = params.get('leave');
  const [tab, setTab] = useState<T>(leaveId ? 'leave' : params.get('tab') === 'received' ? 'received' : params.get('tab') === 'left' ? 'left' : 'received');
  const [as, setAs] = useState<As>(params.get('as') === 'buyer' ? 'buyer' : params.get('as') === 'seller' ? 'seller' : 'all');
  const now = useNow(30000);
  const received = useGame(useShallow((s) => s.feedback.filter((f) => f.to === ME)));
  const left = useGame(useShallow((s) => s.feedback.filter((f) => f.from === ME)));
  const toRateP = useGame(useShallow((s) => s.purchases.filter((p) => p.status === 'delivered' && !p.feedbackLeft)));
  const toRateS = useGame(useShallow((s) => s.sales.filter((x) => (x.status === 'delivered' || x.status === 'completed') && !x.feedbackLeft)));
  const tally = feedbackTally(received);
  const asSeller = received.filter((f) => f.role === 'seller');
  const asBuyer = received.filter((f) => f.role === 'buyer');
  const shown = as === 'seller' ? asSeller : as === 'buyer' ? asBuyer : received;
  const ordered = leaveId ? [...toRateP].sort((a) => (a.id === leaveId ? -1 : 1)) : toRateP;
  return (
    <div>
      <TabHeader title="Feedback" sub={`Feedback score ${tally.score} · ${received.length ? tally.pct : 100}% positive`} />
      <Tabs
        tabs={[
          {
            id: 'leave',
            label: 'Awaiting feedback',
            count: toRateP.length + toRateS.length,
          },
          { id: 'received', label: 'Received', count: received.length },
          { id: 'left', label: 'Left for others', count: left.length },
        ]}
        value={tab}
        onChange={(t) => {
          setTab(t);
          if (leaveId) setParams({}, { replace: true });
        }}
        className="mb-5"
      />
      {tab === 'leave' &&
        (toRateP.length + toRateS.length === 0 ? (
          <EmptyState icon={<Star size={26} />} title="You’re all caught up" body="Once a purchase is delivered you can rate the seller here." />
        ) : (
          <div className="space-y-4">
            {ordered.map((p) => (
              <LeaveForm key={p.id} p={p} highlight={p.id === leaveId} />
            ))}
            {toRateS.length > 0 && (
              <section className="card p-5">
                <h2 className="mb-3 font-bold">Rate your buyers</h2>
                <ul className="divide-y divide-line">
                  {toRateS.map((s) => (
                    <li key={s.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">
                        {s.title} · bought by <strong>{userHandle(s.buyerId)}</strong> for {money(s.price)}
                      </span>
                      <button className="btn-secondary btn-sm" onClick={() => leaveBuyerFeedback(s.id)}>
                        <ThumbsUp size={14} /> Leave positive
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-fg-3">Sellers can only leave positive feedback for buyers.</p>
              </section>
            )}
          </div>
        ))}
      {tab === 'received' && (
        <div className="mb-4 space-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show feedback">
            {(
              [
                ['all', `All ${received.length}`],
                ['seller', `As a seller ${asSeller.length}`],
                ['buyer', `As a buyer ${asBuyer.length}`],
              ] as [As, string][]
            ).map(([id, label]) => (
              <button key={id} className={cx('chip', as === id && 'chip-on')} aria-pressed={as === id} onClick={() => setAs(id)}>
                {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-fg-3">
            “As a seller” is what buyers said about things you sold. “As a buyer” is what sellers said about you after you bought from them. Each order can get one rating, and one member counts toward
            your score at most once a week.
          </p>
        </div>
      )}
      {(tab === 'received' || tab === 'left') && <FeedbackList list={tab === 'received' ? shown : left} now={now} mine={tab === 'left'} />}
    </div>
  );
}

function FeedbackList({ list, now, mine }: { list: FeedbackEntry[]; now: number; mine: boolean }) {
  if (!list.length)
    return <EmptyState icon={<Star size={26} />} title="No feedback yet" body={mine ? 'Feedback you leave for sellers and buyers appears here.' : 'Buy and sell to build your reputation.'} />;
  return (
    <ul className="card divide-y divide-line">
      {list.map((f) => (
        <li key={f.id} className="flex gap-3 p-4 text-sm">
          <span
            className={cx('mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full', f.rating === 'positive' ? 'bg-bb-green-600' : f.rating === 'neutral' ? 'bg-fg-3' : 'bg-bb-red-600')}
            role="img"
            aria-label={`${f.rating} feedback`}
          />
          <div className="min-w-0 flex-1">
            <div>{f.comment}</div>
            <div className="mt-0.5 text-xs text-fg-3">
              {mine
                ? `To ${userHandle(f.to)} · ${f.role === 'seller' ? 'You bought' : 'You sold'}: ${f.title}`
                : f.role === 'buyer'
                  ? `From seller ${userHandle(f.from)} · You bought: ${f.title}`
                  : `From buyer ${userHandle(f.from)} · You sold: ${f.title}`}{' '}
              · {money(f.price)}
            </div>
          </div>
          <span className="shrink-0 text-xs text-fg-3">{ago(f.t, now)}</span>
        </li>
      ))}
    </ul>
  );
}

function LeaveForm({ p, highlight }: { p: Purchase; highlight: boolean }) {
  const [rating, setRating] = useState<FeedbackEntry['rating'] | null>(null);
  const [comment, setComment] = useState('');
  const [stars, setStars] = useState({
    described: 5,
    communication: 5,
    shippingTime: 5,
    shippingCost: 5,
  });
  const [err, setErr] = useState('');
  return (
    <form
      className={cx('card space-y-4 p-5', highlight && 'ring-2 ring-bb-teal')}
      onSubmit={(e) => {
        e.preventDefault();
        if (!rating) return setErr('Choose positive, neutral or negative.');
        if (rating === 'negative' && comment.trim().length < 10) return setErr('Please explain what went wrong (at least 10 characters).');
        leaveSellerFeedback(p.id, rating, comment, stars);
      }}
    >
      <div className="flex items-center gap-3">
        <ItemImage desc={purchaseCover(p)} alt="" className="h-14 w-14 rounded-lg" />
        <div className="min-w-0 flex-1">
          <Link to={`/order/${p.id}`} className="line-clamp-1 text-sm font-semibold hover:underline">
            {p.title}
          </Link>
          <div className="text-xs text-fg-3">
            Seller {userHandle(p.sellerId)} · {money(p.price)}
          </div>
        </div>
      </div>
      <fieldset>
        <legend className="label">How was your experience?</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['positive', 'Positive', ThumbsUp, 'text-bb-green border-bb-green bg-green-50 dark:bg-green-500/10'],
              ['neutral', 'Neutral', Minus, 'text-fg-2 border-fg-3 bg-surface-2'],
              ['negative', 'Negative', ThumbsDown, 'text-bb-red border-bb-red bg-red-50 dark:bg-red-500/10'],
            ] as const
          ).map(([v, l, I, on]) => (
            <button key={v} type="button" aria-pressed={rating === v} onClick={() => (setRating(v), setErr(''))} className={cx('btn btn-sm border-2', rating === v ? on : 'border-line text-fg-2')}>
              <I size={14} /> {l}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <div className="label">Detailed seller ratings</div>
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          <StarInput label="Accurate description" value={stars.described} onChange={(v) => setStars((s) => ({ ...s, described: v }))} />
          <StarInput label="Communication" value={stars.communication} onChange={(v) => setStars((s) => ({ ...s, communication: v }))} />
          <StarInput label="Shipping speed" value={stars.shippingTime} onChange={(v) => setStars((s) => ({ ...s, shippingTime: v }))} />
          <StarInput label="Shipping cost" value={stars.shippingCost} onChange={(v) => setStars((s) => ({ ...s, shippingCost: v }))} />
        </div>
      </div>
      <Field label="Comment (optional)" htmlFor={`fb-${p.id}`} hint={`${comment.length}/80`} error={err}>
        <input id={`fb-${p.id}`} className="input" maxLength={80} value={comment} onChange={(e) => (setComment(e.target.value), setErr(''))} placeholder="Fast shipping, item as described!" />
      </Field>
      <div className="flex justify-end">
        <button className="btn-primary">Leave feedback</button>
      </div>
    </form>
  );
}
