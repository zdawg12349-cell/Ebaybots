import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock, CreditCard, AlertTriangle, Wand2, Megaphone, BadgeCheck, Check, Mail, Gavel, ShoppingCart } from 'lucide-react';
import {
  SIM_BANNER,
  TEST_CARD,
  digitsOnly,
  cardBrand,
  BRAND_LABEL,
  formatCardNumber,
  formatExpiry,
  cvvValid,
  emailValid,
  validateCard,
  isEmailVerified,
  markEmailVerified,
  type FormErrors,
} from '../../checkout/checkout';
import { PROMO_PLANS, activePromo, promoBlocker, buyPromotion, promoPlan, type PromoPlanId } from '../../sell/promote';
import { coverPhoto } from '../../images/photos';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import { ItemImage } from '../components/ItemImage';
import { VerifyEmailModal } from '../components/VerifyEmailModal';
import { Confetti, SuccessCheck } from '../components/Confetti';
import { EmptyState, Field, Countdown } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx, timeLeft } from '../format';

type Phase = 'form' | 'verify' | 'processing' | 'success';

/**
 * Buy a promotion package for one of the player's listings, through the same simulated
 * card checkout as purchases: warning banner, fake card fields, a 5-digit email code the
 * first time an address is used, a processing step and the success checkmark.
 */
export default function PromotePage() {
  const { id = '' } = useParams();
  const L = useGame((s) => s.listings.find((l) => l.id === id));
  const saved = useGame((s) => s.checkout.saved);
  const wallet = useGame((s) => s.wallet);
  const now = useNow(1000);
  useTitle('Promote your listing');

  const current = L ? activePromo(L, now) : null;
  const firstOpen = PROMO_PLANS.find((p) => !current || p.price > current.price)?.id ?? 'premium';
  const [plan, setPlan] = useState<PromoPlanId>(firstOpen === 'boost' ? 'spotlight' : firstOpen);
  const [email, setEmail] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [nameOnCard, setNameOnCard] = useState('');
  const [useSavedCard, setUseSavedCard] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState('');
  const [phase, setPhase] = useState<Phase>('form');
  const [procMsg, setProcMsg] = useState('Processing payment…');
  const [procPct, setProcPct] = useState(0);
  const [bought, setBought] = useState<PromoPlanId | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);
  const successRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (phase === 'success') successRef.current?.focus({ preventScroll: true });
  }, [phase]);

  if (!L || (L.status !== 'active' && phase !== 'success'))
    return (
      <EmptyState
        page
        icon={<Megaphone size={28} />}
        title="This listing can’t be promoted"
        body="Only your own active listings can be promoted."
        action={
          <Link to="/sh/active" className="btn-primary">
            Your active listings
          </Link>
        }
      />
    );

  const chosen = promoPlan(plan)!;
  const blocked = promoBlocker(L, plan, now);
  const short = chosen.price > wallet + 1e-6;
  const brand = useSavedCard && saved ? saved.cardBrand : BRAND_LABEL[cardBrand(cardNumber)];
  const endsIn = L.end - now;

  const autofill = () => {
    if (!saved) return;
    setEmail(saved.address.email);
    setNameOnCard(saved.nameOnCard);
    setExpiry(saved.expiry);
    setUseSavedCard(true);
    setCardNumber('');
    setErrors({});
    setTimeout(() => document.getElementById('pr-cvv')?.focus(), 30);
  };

  const fillTest = () => {
    const yy = (new Date().getFullYear() + 3) % 100;
    setEmail('test.seller@example.com');
    setUseSavedCard(false);
    setCardNumber(TEST_CARD);
    setExpiry(`12/${String(yy).padStart(2, '0')}`);
    setCvv('123');
    setNameOnCard('Test Seller');
    setErrors({});
  };

  const validate = (): boolean => {
    let e: FormErrors = {};
    if (!emailValid(email)) e.email = 'Enter a valid email address for the receipt';
    if (useSavedCard && saved) {
      if (!cvvValid(cvv, 'unknown')) e.cvv = 'Re-enter the 3- or 4-digit security code';
    } else e = { ...e, ...validateCard({ cardNumber, expiry, cvv, nameOnCard }) };
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      const el = document.getElementById(`pr-${first}`);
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
    if (blocked) return setFormError(blocked);
    if (!validate()) return;
    if (short) return setFormError(`Insufficient BotBay balance: ${chosen.name} costs ${money(chosen.price)} and you have ${money(wallet)}.`);
    if (!isEmailVerified(email)) setPhase('verify');
    else process();
  };

  const process = () => {
    setPhase('processing');
    setProcMsg('Processing payment…');
    setProcPct(0);
    const dur = 1800 + Math.random() * 1500;
    const t0 = performance.now();
    const iv = window.setInterval(() => setProcPct(Math.min(100, ((performance.now() - t0) / dur) * 100)), 60);
    timers.current.push(
      window.setTimeout(() => setProcMsg('Setting up your promotion…'), dur * 0.55),
      window.setTimeout(() => {
        clearInterval(iv);
        const last4 = useSavedCard && saved ? saved.cardLast4 : digitsOnly(cardNumber).slice(-4);
        const r = buyPromotion(L.id, plan, last4);
        // the card details are only checked for format; drop them now either way
        setCardNumber('');
        setCvv('');
        if (!r.ok) {
          setPhase('form');
          setFormError(r.error ?? 'Payment failed.');
          return;
        }
        setBought(plan);
        setPhase('success');
        window.scrollTo({ top: 0 });
      }, dur),
    );
    timers.current.push(iv);
  };

  if (phase === 'success' && bought) {
    const p = promoPlan(bought)!;
    return (
      <div className="mx-auto max-w-lg py-12 text-center">
        <Confetti run />
        <div className="flex justify-center">
          <SuccessCheck size={110} />
        </div>
        <h1 ref={successRef} tabIndex={-1} className="mt-5 text-3xl font-black tracking-tight outline-none">
          Promotion active!
        </h1>
        <p className="mt-2 text-fg-2">
          {money(p.price)} was taken from your BotBay balance. <strong>{p.name}</strong> is now running on “{L.title}” for {p.hours >= 48 ? `${p.hours / 24} days` : `${p.hours} hours`}
          {endsIn < p.hours * 3600_000 ? ' (or until the listing ends)' : ''}.
        </p>
        <p className="mt-2 text-sm text-fg-3">More bots will find it. They still only buy or bid if the price is worth it to them.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to={`/itm/${L.id}`} className="btn-primary">
            View listing
          </Link>
          <Link to="/sh/marketing" className="btn-secondary">
            Marketing
          </Link>
        </div>
      </div>
    );
  }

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
        <h1 className="text-2xl font-black tracking-tight">Promote your listing</h1>
        <button type="button" className="btn-secondary btn-sm" onClick={fillTest}>
          <Wand2 size={14} /> Fill with test data
        </button>
      </div>

      <div className="card flex items-center gap-4 p-4">
        <ItemImage desc={coverPhoto(L)} alt="" localOnly className="h-16 w-16 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <Link to={`/itm/${L.id}`} className="line-clamp-1 font-semibold hover:underline">
            {L.title}
          </Link>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-fg-3">
            <span className="inline-flex items-center gap-1">
              {L.format === 'auction' ? <Gavel size={12} /> : <ShoppingCart size={12} />} {L.format === 'auction' ? 'Auction' : 'Buy It Now'} · {money(L.price)}
            </span>
            <span>
              {L.views} views · {L.watchers} watchers
            </span>
            <span className="inline-flex items-center gap-1">
              Ends in <Countdown end={L.end} compact />
            </span>
          </div>
        </div>
        {current && L.promo && (
          <span className="badge bg-bb-violet/15 text-bb-violet">
            {current.name} running · {timeLeft(L.promo.until - now)} left
          </span>
        )}
      </div>

      <form onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]" autoComplete="off">
        <div className="space-y-6">
          <section className="card p-5 sm:p-6" aria-labelledby="h-plan">
            <h2 id="h-plan" className="mb-1 flex items-center gap-2 text-lg font-bold">
              <Megaphone size={18} className="text-bb-violet" /> Choose a package
            </h2>
            <p className="mb-4 text-sm text-fg-2">Pay once, up front. Bigger packages reach more buyers, rank higher and last longer. No fee when it sells.</p>
            <div role="radiogroup" aria-label="Promotion package" className="grid gap-3 sm:grid-cols-2">
              {PROMO_PLANS.map((p) => {
                const no = promoBlocker(L, p.id, now);
                const on = plan === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!!no}
                    onClick={() => (setPlan(p.id), setFormError(''))}
                    className={cx(
                      'relative rounded-2xl border-2 p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50',
                      on ? 'border-bb-violet bg-bb-violet-50 dark:bg-bb-violet/15' : 'border-line hover:border-bb-violet/50',
                      p.highlight && !on && 'border-bb-violet/40',
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-black">{p.name}</span>
                      <span className="text-2xl font-black tabular-nums">{money(p.price)}</span>
                    </div>
                    <div className="text-xs font-semibold text-fg-3">{p.tagline}</div>
                    <ul className="mt-3 space-y-1 text-sm text-fg-2">
                      {p.perks.map((x) => (
                        <li key={x} className="flex gap-1.5">
                          <Check size={14} className="mt-0.5 shrink-0 text-bb-violet" /> {x}
                        </li>
                      ))}
                    </ul>
                    {current?.id === p.id && <span className="mt-2 inline-block text-xs font-semibold text-bb-violet">Running now</span>}
                    {p.id === 'spotlight' && !current && <span className="absolute -top-2.5 right-3 rounded-full bg-bb-violet px-2 py-0.5 text-[10px] font-bold text-white">Popular</span>}
                  </button>
                );
              })}
            </div>
            {L.format === 'auction' && endsIn < chosen.hours * 3600_000 && <p className="mt-3 text-xs text-fg-3">Your auction ends in {timeLeft(endsIn)}, so the promotion runs until then.</p>}
          </section>

          <section className="card p-5 sm:p-6" aria-labelledby="h-pay">
            <h2 id="h-pay" className="mb-3 flex items-center gap-2 text-lg font-bold">
              <CreditCard size={18} className="text-bb-teal" /> Pay with
            </h2>
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" role="note">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> Fake card fields: don’t enter a real card. Use the test card {TEST_CARD}.
            </p>
            {saved && !useSavedCard && (
              <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-bb-teal/40 p-3">
                <BadgeCheck className="text-bb-teal" size={20} />
                <div className="min-w-0 flex-1 truncate text-sm">
                  {saved.cardBrand} •••• {saved.cardLast4} · {saved.nameOnCard}
                </div>
                <button type="button" className="btn-primary btn-sm" onClick={autofill}>
                  Autofill (•••• {saved.cardLast4})
                </button>
              </div>
            )}
            <Field label="Email for the receipt" error={errors.email} htmlFor="pr-email" className="mb-4" hint="Use a made-up address like you@example.com. Nothing is ever sent.">
              <div className="relative">
                <Mail size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
                <input
                  id="pr-email"
                  type="email"
                  className={cx('input pl-9', errors.email && 'input-error')}
                  value={email}
                  onChange={(e) => (setEmail(e.target.value), setErrors((x) => ({ ...x, email: undefined })))}
                  autoComplete="off"
                  placeholder="you@example.com"
                />
              </div>
            </Field>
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
                <Field label="Security code (CVV)" error={errors.cvv} htmlFor="pr-cvv" className="max-w-[180px]">
                  <input
                    id="pr-cvv"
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
                <Field label="Card number" error={errors.cardNumber} htmlFor="pr-cardNumber" className="sm:col-span-6">
                  <div className="relative">
                    <input
                      id="pr-cardNumber"
                      className={cx('input pr-24 font-mono tracking-wider', errors.cardNumber && 'input-error')}
                      value={cardNumber}
                      onChange={(e) => (setCardNumber(formatCardNumber(e.target.value)), setErrors((x) => ({ ...x, cardNumber: undefined })))}
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="4242 4242 4242 4242"
                      aria-describedby="pr-card-brand"
                    />
                    <span id="pr-card-brand" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-md bg-surface-3 px-2 py-0.5 text-xs font-bold text-fg-2">
                      {brand}
                    </span>
                  </div>
                </Field>
                <Field label="Expiry (MM/YY)" error={errors.expiry} htmlFor="pr-expiry" className="sm:col-span-2">
                  <input
                    id="pr-expiry"
                    className={cx('input', errors.expiry && 'input-error')}
                    value={expiry}
                    onChange={(e) => (setExpiry(formatExpiry(e.target.value)), setErrors((x) => ({ ...x, expiry: undefined })))}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="MM/YY"
                  />
                </Field>
                <Field label="Security code" error={errors.cvv} htmlFor="pr-cvv" className="sm:col-span-2">
                  <input
                    id="pr-cvv"
                    className={cx('input', errors.cvv && 'input-error')}
                    value={cvv}
                    onChange={(e) => (setCvv(digitsOnly(e.target.value).slice(0, 4)), setErrors((x) => ({ ...x, cvv: undefined })))}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="123"
                  />
                </Field>
                <Field label="Name on card" error={errors.nameOnCard} htmlFor="pr-nameOnCard" className="sm:col-span-2">
                  <input
                    id="pr-nameOnCard"
                    className={cx('input', errors.nameOnCard && 'input-error')}
                    value={nameOnCard}
                    onChange={(e) => (setNameOnCard(e.target.value), setErrors((x) => ({ ...x, nameOnCard: undefined })))}
                    autoComplete="off"
                  />
                </Field>
              </div>
            )}
            <p className="mt-4 flex items-start gap-2 text-xs text-fg-3">
              <Lock size={13} className="mt-0.5 shrink-0" /> The card is only checked for format (Luhn, expiry, CVV length) and then thrown away. The package is paid from your simulated BotBay balance
              ({money(wallet)}).
            </p>
          </section>
        </div>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Summary</h2>
            <div className="flex justify-between text-sm">
              <span className="text-fg-2">{chosen.name} package</span>
              <span className="tabular-nums">{money(chosen.price)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-fg-2">Runs for</span>
              <span>{endsIn < chosen.hours * 3600_000 ? `${timeLeft(endsIn)} (until it ends)` : chosen.hours >= 48 ? `${chosen.hours / 24} days` : `${chosen.hours} hours`}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-fg-2">Fee when it sells</span>
              <span>None</span>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-xl font-black">
              <span>Total</span>
              <span className="tabular-nums">{money(chosen.price)}</span>
            </div>
            {formError && (
              <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-bb-red dark:bg-red-500/10">
                {formError}
              </div>
            )}
            {blocked && !formError && <div className="rounded-xl bg-surface-2 p-3 text-xs text-fg-2">{blocked}</div>}
            {short && !formError && <div className="rounded-xl bg-red-50 p-3 text-xs text-bb-red dark:bg-red-500/10">Your balance ({money(wallet)}) isn’t enough for this package.</div>}
            <button type="submit" className="btn-primary btn-lg w-full" disabled={phase !== 'form' || short || !!blocked}>
              <Lock size={16} /> Pay {money(chosen.price)} and promote
            </button>
            <p className="text-center text-[11px] text-fg-3">A 5-digit email code is requested the first time you use an email address. Promotions aren’t refundable.</p>
          </div>
        </aside>
      </form>

      <VerifyEmailModal open={phase === 'verify'} email={email} onCancel={() => setPhase('form')} onVerified={() => (markEmailVerified(email), process())} />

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
