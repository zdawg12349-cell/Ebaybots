import { useState } from 'react';
import { Link } from 'react-router-dom';
import { HandCoins, Check, X, Repeat, Clock, Bot as BotIcon } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { acceptBotOffer, declineBotOffer, counterBotOffer } from '../../../sell/sell';
import { ACCEPT_PCTS, DECLINE_PCTS, setOfferRules } from '../../../sell/offerRules';
import { getBot } from '../../../bots/botGen';
import { coverPhoto } from '../../../images/photos';
import type { BotOffer } from '../../../store/types';
import { ItemImage } from '../../components/ItemImage';
import { BotAvatar } from '../../components/Avatar';
import { EmptyState, Modal, Field, Stars } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { money, ago, cx, timeLeft } from '../../format';

const STATUS: Record<BotOffer['status'], { label: string; cls: string }> = {
  pending: { label: 'Needs your answer', cls: 'bg-bb-orange/15 text-bb-orange' },
  countered: { label: 'You countered', cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  accepted: { label: 'Accepted', cls: 'bg-bb-green/15 text-bb-green' },
  purchased: { label: 'Accepted', cls: 'bg-bb-green/15 text-bb-green' },
  declined: { label: 'Declined', cls: 'bg-surface-3 text-fg-2' },
  expired: { label: 'Expired', cls: 'bg-surface-3 text-fg-3' },
  withdrawn: { label: 'Withdrawn', cls: 'bg-surface-3 text-fg-3' },
};

export default function Offers() {
  const now = useNow(1000);
  const offers = useGame((s) => s.botOffers);
  const listings = useGame((s) => s.listings);
  const [tab, setTab] = useState<'open' | 'history'>('open');
  const [counter, setCounter] = useState<BotOffer | null>(null);
  const mine = offers.filter((o) => listings.some((l) => l.id === o.listingId));
  const open = mine.filter((o) => o.status === 'pending' || o.status === 'countered').sort((a, b) => a.expiresAt - b.expiresAt);
  const history = mine.filter((o) => o.status !== 'pending' && o.status !== 'countered').sort((a, b) => b.createdAt - a.createdAt);
  const rows = tab === 'open' ? open : history;

  return (
    <div>
      <HubHeader title="Offers" sub="Best Offers from bots on your Buy It Now listings. Bots have a secret maximum: counter smart." />
      <OfferRulesCard />
      <div className="mb-4 flex gap-1">
        <button className={cx('chip', tab === 'open' && 'chip-on')} onClick={() => setTab('open')} aria-pressed={tab === 'open'}>
          Open {open.length > 0 && <span className="ml-1 opacity-70">{open.length}</span>}
        </button>
        <button className={cx('chip', tab === 'history' && 'chip-on')} onClick={() => setTab('history')} aria-pressed={tab === 'history'}>
          History
        </button>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<HandCoins size={26} />} title={tab === 'open' ? 'No open offers' : 'No offer history yet'} body="Turn on “Allow offers” when you list, and bots will start haggling." />
      ) : (
        <ul className="space-y-3">
          {rows.map((o) => {
            const L = listings.find((l) => l.id === o.listingId)!;
            const bot = getBot(o.botId);
            const pctOf = Math.round((o.amount / L.price) * 100);
            const st = STATUS[o.status];
            const live = L.status === 'active';
            return (
              <li key={o.id} className="card p-4">
                <div className="flex flex-col gap-4 sm:flex-row">
                  <Link to={`/itm/${L.id}`} className="flex min-w-0 flex-1 gap-3">
                    <ItemImage desc={coverPhoto(L)} alt="" className="h-16 w-16 shrink-0 rounded-lg" />
                    <div className="min-w-0">
                      <div className="line-clamp-1 text-sm font-semibold hover:underline">{L.title}</div>
                      <div className="text-xs text-fg-3">Listed at {money(L.price)}</div>
                      <span className={cx('badge mt-1', st.cls)}>{st.label}</span>
                    </div>
                  </Link>
                  <div className="flex items-start gap-3 sm:w-72">
                    <BotAvatar bot={bot} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm">
                        <Link to={`/usr/${o.botId}`} className="font-semibold hover:underline">
                          {bot?.handle ?? 'bot'}
                        </Link>{' '}
                        <span className="text-xs text-fg-3">({bot?.feedbackScore ?? 0})</span>
                      </div>
                      {bot && <Stars value={bot.positivePct / 20} size={11} />}
                      <div className="mt-1 text-2xl font-black tabular-nums">{money(o.amount)}</div>
                      <div className={cx('text-xs font-semibold', pctOf >= 90 ? 'text-bb-green' : pctOf >= 75 ? 'text-fg-2' : 'text-bb-orange')}>
                        {pctOf}% of your price{o.round > 1 ? ` · round ${o.round}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
                {o.message && <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-sm whitespace-pre-line text-fg-2">“{o.message}”</p>}
                {o.status === 'countered' && (
                  <p className="mt-2 text-sm text-fg-2">
                    You countered at <strong>{money(o.counter ?? 0)}</strong>. Waiting for {bot?.handle ?? 'the bot'} to reply…
                  </p>
                )}
                {o.reply && o.status !== 'pending' && (
                  <p className="mt-2 text-sm whitespace-pre-line text-fg-3 italic">
                    {bot?.handle}: “{o.reply}”
                  </p>
                )}
                {o.status === 'pending' && live && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      className="btn-primary btn-sm"
                      onClick={() => {
                        const r = acceptBotOffer(o.id);
                        if (!r.ok) toast('Couldn’t accept', r.error, 'error');
                        else toast('Offer accepted', `${bot?.handle} is paying ${money(o.amount)}. Ship it from Orders.`, 'success', '/sh/orders');
                      }}
                    >
                      <Check size={14} /> Accept {money(o.amount)}
                    </button>
                    <button className="btn-secondary btn-sm" onClick={() => setCounter(o)}>
                      <Repeat size={14} /> Counter
                    </button>
                    <button className="btn-ghost btn-sm text-fg-3" onClick={() => declineBotOffer(o.id)}>
                      <X size={14} /> Decline
                    </button>
                    <span className="ml-auto inline-flex items-center gap-1 text-xs text-fg-3">
                      <Clock size={12} /> expires in {timeLeft(Math.max(0, o.expiresAt - now))}
                    </span>
                  </div>
                )}
                {tab === 'history' && <div className="mt-2 text-xs text-fg-3">Received {ago(o.createdAt, now)}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {counter && <CounterModal o={counter} onClose={() => setCounter(null)} />}
    </div>
  );
}

/** Store-wide automatic answers to offers. */
function OfferRulesCard() {
  const rules = useGame((s) => s.settings.offerRules);
  const accept = rules?.acceptPct ?? 0;
  const decline = rules?.declinePct ?? 0;
  const save = (a: number, d: number) => {
    const r = setOfferRules(a, d);
    if (!r.ok) return toast(r.error ?? 'Couldn’t save', undefined, 'error');
    toast('Offer rules saved', a || d ? 'New offers are answered automatically.' : 'Every offer will wait for you.', 'success');
  };
  return (
    <section className="card mb-4 p-4" aria-labelledby="offer-rules-h">
      <h2 id="offer-rules-h" className="flex items-center gap-2 font-bold">
        <BotIcon size={17} className="text-bb-teal" /> Automatic offer rules
      </h2>
      <p className="mt-1 text-sm text-fg-2">
        Answer offers on all your listings automatically. A listing’s own auto-accept or auto-decline amount (set when you list it, or on the listing page) wins over these. Offers in between still
        wait for you.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          <span className="font-semibold">Auto-accept offers at or above</span>
          <select
            className="input mt-1"
            value={accept}
            onChange={(e) => save(Number(e.target.value), decline && decline >= Number(e.target.value) && Number(e.target.value) ? 0 : decline)}
            id="rule-accept"
          >
            {ACCEPT_PCTS.map((p) => (
              <option key={p} value={p}>
                {p ? `${p}% of my price` : 'Off'}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="font-semibold">Auto-decline offers below</span>
          <select className="input mt-1" value={decline} onChange={(e) => save(accept, Number(e.target.value))} id="rule-decline">
            {DECLINE_PCTS.map((p) => (
              <option key={p} value={p} disabled={!!p && !!accept && p >= accept}>
                {p ? `${p}% of my price` : 'Off'}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}

function CounterModal({ o, onClose }: { o: BotOffer; onClose: () => void }) {
  const L = useGame((s) => s.listings.find((l) => l.id === o.listingId))!;
  const [v, setV] = useState(String(Math.round(((o.amount + L.price) / 2) * 100) / 100));
  const [err, setErr] = useState('');
  const send = () => {
    const r = counterBotOffer(o.id, Number(v));
    if (!r.ok) return setErr(r.error ?? 'Invalid');
    toast('Counteroffer sent', `${money(Number(v))}. The bot will answer shortly.`, 'success');
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Counter this offer"
      size="sm"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={send}>
            Send counteroffer
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-fg-2">
        They offered <strong>{money(o.amount)}</strong>; your price is <strong>{money(L.price)}</strong>. Counter too high and they may walk away.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {[0.25, 0.5, 0.75].map((f) => {
          const x = Math.round((o.amount + (L.price - o.amount) * f) * 100) / 100;
          return (
            <button key={f} className="chip text-xs" onClick={() => (setV(String(x)), setErr(''))}>
              {money(x)}
            </button>
          );
        })}
      </div>
      <Field label="Your counteroffer" htmlFor="counter-in" error={err}>
        <input
          id="counter-in"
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
