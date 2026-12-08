import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, CreditCard, MapPin, ShieldCheck, AlertTriangle, Wand2, Coins, Package, Info, BadgeCheck, HandHeart, Ticket, X, CalendarClock } from 'lucide-react';
import {
  SIM_BANNER,
  TEST_CARD,
  digitsOnly,
  cardBrand,
  BRAND_LABEL,
  formatCardNumber,
  formatExpiry,
  cvvValid,
  validateAddress,
  validateCard,
  saveCheckoutDetails,
  declineSaveDetails,
  isEmailVerified,
  markEmailVerified,
  computeTotals,
  needsAuthentication,
  placeOrder,
  type CheckoutLine,
  type FormErrors,
} from '../../checkout/checkout';
import { cartRows } from '../../sim/actions';
import { priceOrder, type DeliveryChoices } from '../../checkout/pricing';
import { DeliveryPicker } from '../components/DeliveryPicker';
import { CHARITIES, CHECKOUT_DONATION_PCTS, charityById } from '../../sell/charity';
import { couponOff, listingCoupon, normalizeCode } from '../../pricing/coupons';
import { PAY4_EVERY, payLaterBlocker, payLaterSchedule } from '../../checkout/payLater';
import { round2 } from '../../pricing/market';
import { getListing, isActive, currentPrice, sellerOf } from '../../sim/market';
import { ME } from '../../sim/auction';
import { US_STATES } from '../../bots/locations';
import { CONDITION_SHORT } from '../../catalog';
import { coverPhoto } from '../../images/photos';
import { useGame } from '../../store/game';
import type { Address } from '../../store/types';
import { ItemImage } from '../components/ItemImage';
import { VerifyEmailModal } from '../components/VerifyEmailModal';
import { Confetti, SuccessCheck } from '../components/Confetti';
import { EmptyState, Field, Modal, Toggle, AuthBadge } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx } from '../format';

/*
 * ⚠️ SIMULATED CHECKOUT. All form state lives in React component state only. Nothing is sent
 * over the network, nothing is logged, and the full card number / CVV are never stored:
 * if the player opts in, only the last 4 digits, brand, expiry, name and address are kept
 * in this browser's IndexedDB.
 */

type Phase = 'form' | 'verify' | 'processing' | 'success';

interface ViewLine extends CheckoutLine {
  title: string;
  condition: string;
  sellerHandle: string;
  auth: boolean;
  locked: boolean;
}

function buildLines(buyId: string | null): ViewLine[] {
  const rows = cartRows();
  let pick = buyId ? rows.filter((r) => r.listing.id === buyId && r.available) : rows.filter((r) => !r.saved && r.available);
  if (buyId && !pick.length) {
    const L = getListing(buyId);
    if (L && L.sellerId !== ME && isActive(L) && L.format === 'bin') pick = [{ listing: L, price: currentPrice(L), shipping: L.shipping, locked: false, available: true, saved: false }];
  }
  return pick
    .filter((r) => r.listing.sellerId !== ME)
    .map((r) => ({
      listingId: r.listing.id,
      price: r.price,
      shipping: r.shipping,
      title: r.listing.title,
      condition: CONDITION_SHORT[r.listing.condition],
      sellerHandle: sellerOf(r.listing).handle,
      auth: needsAuthentication(r.listing.itemId, r.price),
      locked: r.locked,
    }));
}

const EMPTY_ADDR: Address = { first: '', last: '', email: '', street: '', city: '', region: '', zip: '', country: 'United States' };
const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Germany', 'France', 'Japan', 'Australia', 'Mexico', 'Brazil', 'Italy', 'Spain', 'Netherlands', 'South Korea', 'India'];

export default function CheckoutPage() {
  useTitle('Checkout');
  const [params] = useSearchParams();
  const buyId = params.get('buy');
  const nav = useNavigate();
  const saved = useGame((s) => s.checkout.saved);
  const askedToSave = useGame((s) => s.checkout.askedToSave);
  const wallet = useGame((s) => s.wallet);
  const botbucks = useGame((s) => s.botbucks);
  const profile = useGame((s) => s.profile);

  const [lines] = useState(() => buildLines(buyId));
  const [addr, setAddr] = useState<Address>(EMPTY_ADDR);
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [nameOnCard, setNameOnCard] = useState('');
  const [useSavedCard, setUseSavedCard] = useState(false);
  const [useBB, setUseBB] = useState(botbucks > 0);
  const [choices, setChoices] = useState<DeliveryChoices>({});
  const [give, setGive] = useState({ charityId: CHARITIES[0].id, pct: 0 });
  const [codes, setCodes] = useState<string[]>([]);
  const [codeIn, setCodeIn] = useState('');
  const [codeErr, setCodeErr] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState('');
  const [phase, setPhase] = useState<Phase>('form');
  const [procMsg, setProcMsg] = useState('Processing payment…');
  const [procPct, setProcPct] = useState(0);
  const [orderId, setOrderId] = useState('');
  const [paid, setPaid] = useState({ charge: 0, botbucks: 0, donation: 0, later: 0 });
  const [pay4, setPay4] = useState(false);
  const [askSave, setAskSave] = useState(false);
  const [autofilled, setAutofilled] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);
  // Move focus to the result so screen readers announce it (the form it replaced is gone)
  const successRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (phase === 'success') successRef.current?.focus({ preventScroll: true });
  }, [phase]);

  const totals = computeTotals(lines, useBB, choices, give, codes);
  const priced = priceOrder(lines, choices, codes);
  const applyCode = () => {
    const code = normalizeCode(codeIn);
    if (!code) return;
    if (codes.includes(code)) return setCodeErr('That code is already applied.');
    const hit = lines.some((l) => {
      const L = getListing(l.listingId);
      return L && couponOff(L, code) > 0;
    });
    if (!hit) return setCodeErr('That code doesn’t match an item in this order. Codes only work on the listing they’re in.');
    setCodes((c) => [...c, code]);
    setCodeIn('');
    setCodeErr('');
  };
  const after = new Map(priced.lines.map((l) => [l.listingId, l]));
  const brand = useSavedCard && saved ? saved.cardBrand : BRAND_LABEL[cardBrand(cardNumber)];
  // Pay in 4 splits the order (the donation is paid now)
  const financed = round2(totals.charge - totals.donation);
  const sched = payLaterSchedule(financed);
  const pay4Why = payLaterBlocker(financed);
  const usePay4 = pay4 && !pay4Why;
  const dueNow = usePay4 ? round2(sched.today + totals.donation) : totals.charge;
  const short = dueNow > wallet + 1e-6;

  if (!lines.length && phase !== 'success')
    return (
      <EmptyState
        page
        icon={<Package size={28} />}
        title="There’s nothing to check out"
        body="The item may have sold, or your cart is empty."
        action={
          <Link to="/cart" className="btn-primary">
            Go to cart
          </Link>
        }
      />
    );

  const set = (k: keyof Address) => (e: { target: { value: string } }) => {
    setAddr((a) => ({ ...a, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  const autofill = () => {
    if (!saved) return;
    setAddr({ ...saved.address });
    setNameOnCard(saved.nameOnCard);
    setExpiry(saved.expiry);
    setUseSavedCard(true);
    setCardNumber('');
    setErrors({});
    setAutofilled(true);
    setTimeout(() => document.getElementById('co-cvv')?.focus(), 30);
  };

  const fillTest = () => {
    const [city, region] = profile.home.label.split(',').map((s) => s.trim());
    const yy = (new Date().getFullYear() + 3) % 100;
    setAddr({
      first: 'Test',
      last: 'Buyer',
      email: 'test.buyer@example.com',
      street: '123 Simulation Way',
      city: city || 'Austin',
      region: US_STATES.includes(region) ? region : 'TX',
      zip: '73301',
      country: 'United States',
    });
    setUseSavedCard(false);
    setCardNumber(TEST_CARD);
    setExpiry(`12/${String(yy).padStart(2, '0')}`);
    setCvv('123');
    setNameOnCard('Test Buyer');
    setErrors({});
  };

  const validate = (): boolean => {
    let e: FormErrors = validateAddress(addr);
    if (useSavedCard && saved) {
      if (!cvvValid(cvv, 'unknown')) e.cvv = 'Re-enter the 3- or 4-digit security code';
    } else e = { ...e, ...validateCard({ cardNumber, expiry, cvv, nameOnCard }) };
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      const el = document.getElementById(`co-${first}`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
      return false;
    }
    return true;
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (phase !== 'form') return;
    setFormError('');
    if (!validate()) return;
    if (short) return setFormError(`Insufficient BotBay balance: you need ${money(dueNow)} today and you have ${money(wallet)}.`);
    if (!isEmailVerified(addr.email)) setPhase('verify');
    else process();
  };

  const process = () => {
    setPhase('processing');
    setProcMsg('Processing payment…');
    setProcPct(0);
    const dur = 2000 + Math.random() * 2000;
    const t0 = performance.now();
    const iv = window.setInterval(() => setProcPct(Math.min(100, ((performance.now() - t0) / dur) * 100)), 60);
    timers.current.push(
      window.setTimeout(() => setProcMsg('Confirming with seller…'), dur * 0.55),
      window.setTimeout(() => {
        clearInterval(iv);
        const last4 = useSavedCard && saved ? saved.cardLast4 : digitsOnly(cardNumber).slice(-4);
        const r = placeOrder(
          lines.map(({ listingId, price, shipping }) => ({ listingId, price, shipping })),
          { ...addr, email: addr.email.trim() },
          last4,
          useBB,
          choices,
          give,
          codes,
          usePay4,
        );
        if (!r.ok) {
          setPhase('form');
          setFormError(r.error ?? 'Payment failed.');
          return;
        }
        setOrderId(r.orderId!);
        setPaid({ charge: dueNow, botbucks: totals.botbucks, donation: totals.donation, later: usePay4 ? round2(financed - sched.today) : 0 });
        setPhase('success');
        window.scrollTo({ top: 0 });
        if (!useSavedCard && !saved && !askedToSave) timers.current.push(window.setTimeout(() => setAskSave(true), 1700));
        else timers.current.push(window.setTimeout(() => nav(`/checkout/done/${r.orderId}`, { replace: true }), 3200));
      }, dur),
    );
    timers.current.push(iv);
  };

  const finishSave = (yes: boolean) => {
    if (yes) saveCheckoutDetails(addr, cardNumber, expiry, nameOnCard);
    else declineSaveDetails();
    // wipe the sensitive fields from memory right away
    setCardNumber('');
    setCvv('');
    setAskSave(false);
    nav(`/checkout/done/${orderId}`, { replace: true });
  };

  if (phase === 'success')
    return (
      <div className="mx-auto max-w-lg py-12 text-center">
        <Confetti run />
        <div className="flex justify-center">
          <SuccessCheck size={110} />
        </div>
        <h1 ref={successRef} tabIndex={-1} className="mt-5 text-3xl font-black tracking-tight outline-none">
          Payment successful!
        </h1>
        <p className="mt-2 text-fg-2">
          {money(paid.charge)} was taken from your BotBay balance{paid.botbucks ? ` (plus ${money(paid.botbucks)} in BotBucks)` : ''}
          {paid.donation ? `, including your ${money(paid.donation)} donation. Thank you!` : '.'}
          {paid.later > 0 && ` The other ${money(paid.later)} is paid in 3 payments over the next 3 hours (Pay in 4).`} Your seller{lines.length > 1 ? 's have' : ' has'} been notified.
        </p>
        <button className="btn-primary mt-6" onClick={() => (askSave ? undefined : nav(`/checkout/done/${orderId}`, { replace: true }))} disabled={askSave}>
          View order details
        </button>
        <Modal
          open={askSave}
          onClose={() => finishSave(false)}
          title="Save your details for next time?"
          size="sm"
          footer={
            <>
              <button className="btn-ghost" onClick={() => finishSave(false)}>
                Not now
              </button>
              <button className="btn-primary" data-autofocus onClick={() => finishSave(true)}>
                Save details
              </button>
            </>
          }
        >
          <div className="space-y-3 text-left text-sm text-fg-2">
            <p>
              Check out faster with Autofill. We’ll remember your address and card ending in <strong>{digitsOnly(cardNumber).slice(-4)}</strong>.
            </p>
            <ul className="space-y-1.5 text-xs">
              <li className="flex gap-2">
                <Lock size={13} className="mt-0.5 shrink-0 text-bb-teal" /> Stored only in this browser (IndexedDB). Never uploaded.
              </li>
              <li className="flex gap-2">
                <ShieldCheck size={13} className="mt-0.5 shrink-0 text-bb-teal" /> The full card number and security code are never saved, only the last 4 digits, brand and expiry.
              </li>
              <li className="flex gap-2">
                <Info size={13} className="mt-0.5 shrink-0 text-bb-teal" /> Remove them any time in My BotBay → Settings → “Forget saved details”.
              </li>
            </ul>
          </div>
        </Modal>
      </div>
    );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div
        role="note"
        aria-label="Simulation warning"
        className="flex items-start gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-sm font-semibold text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/10 dark:text-amber-200"
      >
        <span>{SIM_BANNER}</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black tracking-tight">Checkout</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary btn-sm" onClick={fillTest}>
            <Wand2 size={14} /> Fill with test data
          </button>
        </div>
      </div>

      {saved && !autofilled && (
        <div className="card flex flex-wrap items-center gap-3 border-bb-teal/40 p-4">
          <BadgeCheck className="text-bb-teal" size={22} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">Use your saved details</div>
            <div className="truncate text-fg-2">
              {saved.address.first} {saved.address.last} · {saved.address.street}, {saved.address.city} · {saved.cardBrand} •••• {saved.cardLast4}
            </div>
          </div>
          <button type="button" className="btn-primary btn-sm" onClick={autofill}>
            Autofill (•••• {saved.cardLast4})
          </button>
        </div>
      )}

      <form onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px]" autoComplete="off">
        <div className="space-y-6">
          {/* ── ship to ── */}
          <section className="card p-5 sm:p-6" aria-labelledby="h-ship">
            <h2 id="h-ship" className="mb-4 flex items-center gap-2 text-lg font-bold">
              <MapPin size={18} className="text-bb-teal" /> Ship to
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="First name" error={errors.first} htmlFor="co-first">
                <input id="co-first" className={cx('input', errors.first && 'input-error')} value={addr.first} onChange={set('first')} autoComplete="off" />
              </Field>
              <Field label="Last name" error={errors.last} htmlFor="co-last">
                <input id="co-last" className={cx('input', errors.last && 'input-error')} value={addr.last} onChange={set('last')} autoComplete="off" />
              </Field>
              <Field label="Email" error={errors.email} htmlFor="co-email" className="sm:col-span-2" hint="Use a made-up address like you@example.com. Nothing is ever sent.">
                <input id="co-email" type="email" className={cx('input', errors.email && 'input-error')} value={addr.email} onChange={set('email')} autoComplete="off" placeholder="you@example.com" />
              </Field>
              <Field label="Street address" error={errors.street} htmlFor="co-street" className="sm:col-span-2">
                <input id="co-street" className={cx('input', errors.street && 'input-error')} value={addr.street} onChange={set('street')} autoComplete="off" />
              </Field>
              <Field label="City" error={errors.city} htmlFor="co-city">
                <input id="co-city" className={cx('input', errors.city && 'input-error')} value={addr.city} onChange={set('city')} autoComplete="off" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label={addr.country === 'United States' ? 'State' : 'Region'} error={errors.region} htmlFor="co-region">
                  {addr.country === 'United States' ? (
                    <select id="co-region" className={cx('input', errors.region && 'input-error')} value={addr.region} onChange={set('region')}>
                      <option value="">—</option>
                      {US_STATES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  ) : (
                    <input id="co-region" className={cx('input', errors.region && 'input-error')} value={addr.region} onChange={set('region')} autoComplete="off" />
                  )}
                </Field>
                <Field label={addr.country === 'United States' ? 'ZIP' : 'Postcode'} error={errors.zip} htmlFor="co-zip">
                  <input
                    id="co-zip"
                    className={cx('input', errors.zip && 'input-error')}
                    value={addr.zip}
                    onChange={set('zip')}
                    autoComplete="off"
                    inputMode={addr.country === 'United States' ? 'numeric' : 'text'}
                  />
                </Field>
              </div>
              <Field label="Country" error={errors.country} htmlFor="co-country" className="sm:col-span-2">
                <select id="co-country" className="input" value={addr.country} onChange={(e) => setAddr((a) => ({ ...a, country: e.target.value, region: '' }))}>
                  {COUNTRIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
          </section>

          {/* ── pay with ── */}
          <section className="card p-5 sm:p-6" aria-labelledby="h-pay">
            <h2 id="h-pay" className="mb-3 flex items-center gap-2 text-lg font-bold">
              <CreditCard size={18} className="text-bb-teal" /> Pay with
            </h2>
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" role="note">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> Fake card fields: don’t enter a real card. Use the test card {TEST_CARD}.
            </p>
            {useSavedCard && saved ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border-2 border-bb-teal bg-bb-teal-50 p-4 dark:bg-bb-teal/10">
                  <div className="flex items-center gap-3">
                    <CreditCard className="text-bb-teal" />
                    <div>
                      <div className="font-semibold">
                        {saved.cardBrand} •••• {saved.cardLast4}
                      </div>
                      <div className="text-xs text-fg-3">
                        {saved.nameOnCard} · Expires {saved.expiry}
                      </div>
                    </div>
                  </div>
                  <button type="button" className="link text-sm" onClick={() => (setUseSavedCard(false), setExpiry(''), setCvv(''))}>
                    Use a different card
                  </button>
                </div>
                <Field label="Security code (CVV)" error={errors.cvv} htmlFor="co-cvv" className="max-w-[180px]">
                  <input
                    id="co-cvv"
                    className={cx('input', errors.cvv && 'input-error')}
                    value={cvv}
                    onChange={(e) => (setCvv(digitsOnly(e.target.value).slice(0, 4)), setErrors((x) => ({ ...x, cvv: undefined })))}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="123"
                  />
                </Field>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-6">
                <Field label="Card number" error={errors.cardNumber} htmlFor="co-cardNumber" className="sm:col-span-6">
                  <div className="relative">
                    <input
                      id="co-cardNumber"
                      className={cx('input pr-24 font-mono tracking-wider', errors.cardNumber && 'input-error')}
                      value={cardNumber}
                      onChange={(e) => (setCardNumber(formatCardNumber(e.target.value)), setErrors((x) => ({ ...x, cardNumber: undefined })))}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="4242 4242 4242 4242"
                      aria-describedby="co-card-brand"
                    />
                    <span id="co-card-brand" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md bg-surface-3 px-2 py-0.5 text-xs font-bold text-fg-2">
                      {brand}
                    </span>
                  </div>
                </Field>
                <Field label="Expiry (MM/YY)" error={errors.expiry} htmlFor="co-expiry" className="sm:col-span-2">
                  <input
                    id="co-expiry"
                    className={cx('input', errors.expiry && 'input-error')}
                    value={expiry}
                    onChange={(e) => (setExpiry(formatExpiry(e.target.value)), setErrors((x) => ({ ...x, expiry: undefined })))}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="MM/YY"
                  />
                </Field>
                <Field label="Security code" error={errors.cvv} htmlFor="co-cvv" className="sm:col-span-2">
                  <input
                    id="co-cvv"
                    className={cx('input', errors.cvv && 'input-error')}
                    value={cvv}
                    onChange={(e) => (setCvv(digitsOnly(e.target.value).slice(0, 4)), setErrors((x) => ({ ...x, cvv: undefined })))}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="123"
                  />
                </Field>
                <Field label="Name on card" error={errors.nameOnCard} htmlFor="co-nameOnCard" className="sm:col-span-2">
                  <input
                    id="co-nameOnCard"
                    className={cx('input', errors.nameOnCard && 'input-error')}
                    value={nameOnCard}
                    onChange={(e) => (setNameOnCard(e.target.value), setErrors((x) => ({ ...x, nameOnCard: undefined })))}
                    autoComplete="off"
                  />
                </Field>
              </div>
            )}
            <p className="mt-4 flex items-start gap-2 text-xs text-fg-3">
              <Lock size={13} className="mt-0.5 shrink-0" /> The card is only checked for format (Luhn, expiry, CVV length) and then thrown away. Your order is paid from your simulated BotBay balance
              ({money(wallet)}).
            </p>
          </section>

          {/* ── review ── */}
          <section className="card p-5 sm:p-6" aria-labelledby="h-review">
            <h2 id="h-review" className="mb-4 text-lg font-bold">
              Review item{lines.length > 1 ? 's' : ''} and shipping
            </h2>
            <ul className="divide-y divide-line">
              {lines.map((l) => {
                const L = getListing(l.listingId);
                return (
                  <li key={l.listingId} className="flex gap-4 py-4 first:pt-0 last:pb-0">
                    {L && <ItemImage desc={coverPhoto(L)} alt="" localOnly className="h-20 w-20 shrink-0 rounded-xl" />}
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-sm font-medium">{l.title}</div>
                      <div className="text-xs text-fg-3">
                        {l.condition} · Seller: {l.sellerHandle}
                      </div>
                      {after.get(l.listingId)!.coupon ? (
                        <div className="mt-1 text-xs font-semibold text-bb-green">
                          Coupon {after.get(l.listingId)!.coupon!.code}: −{money(after.get(l.listingId)!.coupon!.saved)}
                        </div>
                      ) : L && listingCoupon(L) && L.kind !== 'user' ? (
                        <div className="mt-1 text-xs text-bb-orange">🏷️ This listing has a coupon code in its title. Enter it below to save.</div>
                      ) : null}
                      {after.get(l.listingId)!.volume && (
                        <div className="mt-1 text-xs font-semibold text-bb-green">
                          Volume discount: {Math.round(after.get(l.listingId)!.volume!.rate * 100)}% off for buying {after.get(l.listingId)!.volume!.with}
                        </div>
                      )}
                      {l.auth && (
                        <div className="mt-1.5">
                          <AuthBadge small />
                          <span className="ml-1 text-xs text-fg-3">Inspected by BotBay authenticators before it reaches you</span>
                        </div>
                      )}
                    </div>
                    <div className="text-right text-sm">
                      {after.get(l.listingId)!.volume || after.get(l.listingId)!.coupon ? (
                        <div className="tabular-nums">
                          <s className="text-xs text-fg-3">{money(l.price)}</s> <span className="font-bold text-bb-green">{money(after.get(l.listingId)!.price)}</span>
                        </div>
                      ) : (
                        <div className="font-bold tabular-nums">{money(l.price)}</div>
                      )}
                      <ShipCell line={after.get(l.listingId)!} />
                    </div>
                  </li>
                );
              })}
            </ul>
            {priced.sellers.map((d) => (
              <DeliveryPicker key={d.sellerId} d={d} onChange={(k) => setChoices((c) => ({ ...c, [d.sellerId]: k }))} />
            ))}
            {priced.combinedGroups.map((g) => (
              <p key={g.sellerId} className="mt-4 flex items-start gap-2 rounded-xl bg-green-50 p-3 text-xs text-fg-2 dark:bg-green-500/10">
                <Package size={14} className="mt-0.5 shrink-0 text-bb-green" />
                <span>
                  <strong className="text-fg">Combined shipping from {lines.find((l) => l.listingId === g.listingIds[0])!.sellerHandle}:</strong> {g.listingIds.length} items ship together in one
                  package. Each extra item ships {Math.round(g.pct * 100)}% cheaper, saving you {money(g.saved)}.
                </span>
              </p>
            ))}
          </section>
        </div>

        {/* ── summary ── */}
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Order summary</h2>
            <Row label={`Items (${lines.length})`} v={money(totals.subtotal)} />
            {totals.volumeSaved > 0 && <Row label="Volume discount" v={`−${money(totals.volumeSaved)}`} className="text-bb-green" />}
            {totals.couponSaved > 0 && <Row label="Coupons" v={`−${money(totals.couponSaved)}`} className="text-bb-green" />}
            <Row label="Shipping" v={totals.shipping ? money(totals.shipping) : 'Free'} />
            {totals.speedFees > 0 && <Row label="incl. faster shipping" v={money(totals.speedFees)} className="text-fg-3" />}
            {totals.combinedSaved > 0 && <Row label="Combined shipping saved" v={`−${money(totals.combinedSaved)}`} className="text-bb-green" />}
            {totals.pickupSaved > 0 && <Row label="Local pickup saved" v={`−${money(totals.pickupSaved)}`} className="text-bb-green" />}
            <Row label="Tax" v={money(totals.tax)} hint="Simulated: no sales tax" />
            {botbucks > 0 && (
              <div className="rounded-xl bg-surface-2 p-3">
                <Toggle
                  checked={useBB}
                  onChange={setUseBB}
                  label={
                    <span className="inline-flex items-center gap-1.5">
                      <Coins size={14} className="text-bb-yellow" /> Use BotBucks ({money(botbucks)})
                    </span>
                  }
                  id="co-bb"
                />
              </div>
            )}
            {totals.botbucks > 0 && <Row label="BotBucks" v={`−${money(totals.botbucks)}`} className="text-bb-green" />}
            <div className="rounded-xl bg-surface-2 p-3" data-testid="coupon-entry">
              <label htmlFor="co-code" className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
                <Ticket size={15} className="text-bb-orange" aria-hidden /> Coupon code
              </label>
              <div className="flex gap-2">
                <input
                  id="co-code"
                  className="input py-1.5 text-sm uppercase"
                  value={codeIn}
                  maxLength={12}
                  onChange={(e) => (setCodeIn(e.target.value), setCodeErr(''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyCode();
                    }
                  }}
                  placeholder="e.g. SAVE5"
                  aria-describedby={codeErr ? 'co-code-err' : undefined}
                />
                <button type="button" className="btn-secondary btn-sm" onClick={applyCode} disabled={!codeIn.trim()}>
                  Apply
                </button>
              </div>
              {codeErr && (
                <p id="co-code-err" role="alert" className="mt-1 text-xs text-bb-red">
                  {codeErr}
                </p>
              )}
              {codes.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {codes.map((c) => (
                    <span key={c} className="inline-flex items-center gap-1 rounded-full bg-bb-green/12 px-2 py-0.5 text-xs font-semibold text-bb-green">
                      {c}
                      <button type="button" aria-label={`Remove code ${c}`} onClick={() => setCodes((x) => x.filter((y) => y !== c))}>
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <fieldset className="rounded-xl bg-surface-2 p-3" data-testid="checkout-donation">
              <legend className="sr-only">Give to charity</legend>
              <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <HandHeart size={15} className="text-pink-600" aria-hidden /> Give to charity <span className="font-normal text-fg-3">(optional)</span>
              </div>
              <select className="input mb-2 py-1.5 text-sm" value={give.charityId} onChange={(e) => setGive((g) => ({ ...g, charityId: e.target.value }))} aria-label="Charity" id="co-charity">
                {CHARITIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Donation as a share of the order total">
                {[0, ...CHECKOUT_DONATION_PCTS].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={cx('chip px-2 py-0.5 text-xs', give.pct === p && 'chip-on')}
                    aria-pressed={give.pct === p}
                    onClick={() => setGive((g) => ({ ...g, pct: p }))}
                  >
                    {p === 0 ? 'None' : `${Math.round(p * 100)}%`}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-fg-3">
                {give.pct > 0
                  ? `${Math.round(give.pct * 100)}% of your ${money(totals.total)} order goes to ${charityById(give.charityId)!.name}, which ${charityById(give.charityId)!.cause}. Donations are final, even if the order is refunded.`
                  : 'Add a share of your order total as a donation. It’s added on top of what you pay.'}
              </p>
            </fieldset>
            {totals.donation > 0 && <Row label={`Donation (${Math.round(give.pct * 100)}%)`} v={`+${money(totals.donation)}`} className="text-pink-700 dark:text-pink-300" />}
            <div className="flex justify-between border-t border-line pt-3 text-xl font-black">
              <span>Order total</span>
              <span className="tabular-nums">{money(totals.charge)}</span>
            </div>
            <fieldset className="rounded-xl bg-surface-2 p-3 text-sm" data-testid="pay-option">
              <legend className="sr-only">How to pay</legend>
              <label className="flex cursor-pointer items-center justify-between gap-2 py-1">
                <span className="flex items-center gap-2">
                  <input type="radio" name="pay4" checked={!usePay4} onChange={() => setPay4(false)} /> Pay in full now
                </span>
                <strong className="tabular-nums">{money(totals.charge)}</strong>
              </label>
              <label className={cx('flex items-start justify-between gap-2 py-1', pay4Why ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
                <span className="flex items-start gap-2">
                  <input type="radio" name="pay4" id="co-pay4" className="mt-1" checked={usePay4} disabled={!!pay4Why} onChange={() => setPay4(true)} />
                  <span>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <CalendarClock size={14} className="text-bb-violet" aria-hidden /> Pay in 4, no interest
                    </span>
                    <span className="block text-xs text-fg-3">
                      {money(sched.today)} today, then 3 × {money(sched.later[0].amount)}, one every {Math.round(PAY4_EVERY / 60000)} minutes
                    </span>
                  </span>
                </span>
              </label>
              <p className="mt-1 text-[11px] text-fg-3" data-testid="pay4-note">
                {pay4Why ??
                  'Payments come out of your balance automatically. Miss one and a late fee (up to $5) is added and you can’t buy anything until it’s paid. Returns cancel what you still owe.'}
              </p>
            </fieldset>
            {usePay4 && <Row label="Due today" v={money(dueNow)} className="font-bold" />}
            {formError && (
              <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-bb-red dark:bg-red-500/10">
                {formError}
              </div>
            )}
            {short && !formError && (
              <div className="rounded-xl bg-red-50 p-3 text-xs text-bb-red dark:bg-red-500/10" data-testid="checkout-short">
                Your balance ({money(wallet)}) isn’t enough for this order. {!pay4Why && !usePay4 ? 'Try Pay in 4 above, or ' : ''}
                <Link to="/my/wallet" className="font-semibold underline">
                  see ways to get money
                </Link>{' '}
                (Instant Sell, listing your items).
              </div>
            )}
            <button type="submit" className="btn-primary btn-lg w-full" disabled={phase !== 'form' || short}>
              <Lock size={16} /> Place order
            </button>
            <p className="text-center text-[11px] text-fg-3">
              By confirming you agree to BotBay’s (pretend) User Agreement. A 5-digit email code is requested the first time you use an email address.
            </p>
            <p className="flex items-start gap-2 border-t border-line pt-3 text-xs text-fg-3">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-bb-teal" /> BotBay Money Back Guarantee: get the item you ordered or your money back.
            </p>
          </div>
        </aside>
      </form>

      <VerifyEmailModal open={phase === 'verify'} email={addr.email} onCancel={() => setPhase('form')} onVerified={() => (markEmailVerified(addr.email), process())} />

      {phase === 'processing' && (
        <div className="fixed inset-0 z-[85] grid place-items-center bg-black/40 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="proc-msg">
          <div className="card w-full max-w-sm p-7 text-center">
            <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-bb-teal border-t-transparent" aria-hidden />
            <div id="proc-msg" className="mt-5 text-lg font-bold" aria-live="polite">
              {procMsg}
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-3">
              <div className="h-full rounded-full bg-bb-teal-600 transition-[width] duration-100" style={{ width: `${procPct}%` }} />
            </div>
            <p className="mt-3 text-xs text-fg-3">Please don’t close this page.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function ShipCell({ line }: { line: ReturnType<typeof priceOrder>['lines'][number] }) {
  if (line.delivery === 'pickup') return <div className="text-xs font-semibold text-bb-green">Local pickup · free</div>;
  const base = line.shipping - line.speedFee;
  return (
    <div className="text-xs">
      {base < line.listShipping - 0.005 ? (
        <>
          <s className="text-fg-3">{money(line.listShipping)}</s> <span className="font-semibold text-bb-green">+{money(base)} combined</span>
        </>
      ) : (
        <span className="text-fg-3">{line.listShipping ? `+${money(line.listShipping)}` : 'Free shipping'}</span>
      )}
      {line.speedFee > 0 && (
        <div className="text-fg-3">
          +{money(line.speedFee)} {line.delivery === 'oneday' ? 'one-day' : 'expedited'}
        </div>
      )}
    </div>
  );
}

function Row({ label, v, hint, className }: { label: string; v: string; hint?: string; className?: string }) {
  return (
    <div className={cx('flex justify-between text-sm', className)}>
      <span className="text-fg-2" title={hint}>
        {label}
      </span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}
