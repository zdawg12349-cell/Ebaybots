import { useState } from 'react';
import { HandCoins } from 'lucide-react';
import type { Listing } from '../../../sim/types';
import { makeOffer, offersLeft, MAX_OFFER_ROUNDS } from '../../../sim/actions';
import { Modal, Field } from '../../components/ui';
import { money } from '../../format';
import { toast } from '../../../store/game';

export function OfferModal({ L, open, onClose, counterTo }: { L: Listing; open: boolean; onClose: () => void; counterTo?: number }) {
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const left = offersLeft(L.id);
  const submit = () => {
    const v = Number(amount);
    if (!amount || !Number.isFinite(v) || v <= 0) return setErr('Enter an offer amount.');
    const r = makeOffer(L, v, msg);
    if (!r.ok) return setErr(r.error ?? 'Could not send offer.');
    toast('Offer sent', `${money(v)} to the seller. You’ll be notified when they respond.`, 'success');
    setAmount('');
    setMsg('');
    onClose();
  };
  const presets = [0.9, 0.85, 0.8].map((f) => Math.floor(L.price * f));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={counterTo ? 'Send a counteroffer' : 'Make an offer'}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" onClick={submit} disabled={left <= 0}>
            <HandCoins size={16} /> Review & send offer
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-baseline justify-between rounded-xl bg-surface-2 p-3 text-sm">
          <span className="text-fg-2">Buy It Now price</span>
          <span className="text-lg font-bold">{money(L.price)}</span>
        </div>
        {counterTo !== undefined && (
          <p className="rounded-xl bg-bb-violet-50 p-3 text-sm text-bb-violet dark:bg-bb-violet/15 dark:text-violet-200">
            The seller countered with <strong>{money(counterTo)}</strong>. Offer something in between, or accept their counter instead.
          </p>
        )}
        <Field
          label="Your offer"
          error={err}
          hint={`You have ${left} of ${MAX_OFFER_ROUNDS} offers left on this item. Offers are binding: if the seller accepts, you agree to buy.`}
          htmlFor="offer-amt"
        >
          <div className="relative">
            <span className="absolute top-1/2 left-3.5 -translate-y-1/2 text-fg-3">$</span>
            <input
              id="offer-amt"
              data-autofocus
              inputMode="decimal"
              className={`input pl-7 text-lg font-semibold ${err ? 'input-error' : ''}`}
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value.replace(/[^0-9.]/g, ''));
                setErr('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="0.00"
            />
          </div>
        </Field>
        <div className="flex flex-wrap gap-2">
          {presets.map((p, i) => (
            <button key={p} className="chip" onClick={() => setAmount(String(p))}>
              {money(p, { cents: false })} <span className="text-fg-3">({[10, 15, 20][i]}% off)</span>
            </button>
          ))}
        </div>
        <Field label="Message to seller (optional)" htmlFor="offer-msg">
          <textarea id="offer-msg" className="input min-h-20" maxLength={250} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. Can pay right away!" />
        </Field>
      </div>
    </Modal>
  );
}
