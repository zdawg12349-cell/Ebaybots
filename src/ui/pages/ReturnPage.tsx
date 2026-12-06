import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ShieldCheck, Camera, X, AlertTriangle, PackageOpen, Info } from 'lucide-react';
import { useGame, nextId, toast } from '../../store/game';
import { canOpenCase, openCase, returnBlocker } from '../../returns/cases';
import { savePhoto } from '../../lib/persist';
import { CASE_REASON_LABEL, type CaseReason } from '../../store/types';
import { CONDITION_LABEL } from '../../catalog';
import { getBot } from '../../bots/botGen';
import { purchaseCover } from '../purchasePhoto';
import { processImage } from './sell/PhotoManager';
import { ItemImage } from '../components/ItemImage';
import { Breadcrumbs, EmptyState, Field } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx } from '../format';

const REASONS: CaseReason[] = ['not_as_described', 'doesnt_work', 'missing_parts', 'damaged', 'wrong_item', 'counterfeit', 'changed_mind'];

const HINT: Record<CaseReason, string> = {
  not_as_described: 'Condition is worse than the listing said (scratches, wear, stains…).',
  doesnt_work: 'It powers on but doesn’t work properly, or not at all.',
  missing_parts: 'Something shown or described in the listing isn’t in the box.',
  damaged: 'It was damaged in shipping.',
  wrong_item: 'You got a different model, size or color.',
  counterfeit: 'It looks fake: wrong logos, cheap materials, odd packaging.',
  changed_mind: 'Nothing is wrong with it; you just don’t want it.',
};

export default function ReturnPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const p = useGame((s) => s.purchases.find((x) => x.id === id));
  const [reason, setReason] = useState<CaseReason | null>(null);
  const [details, setDetails] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [err, setErr] = useState<{ reason?: string; details?: string }>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useTitle('Return an item');

  if (!p)
    return (
      <EmptyState
        page
        title="Purchase not found"
        action={
          <Link to="/my/purchases" className="btn-primary">
            Your purchases
          </Link>
        }
      />
    );
  const seller = getBot(p.sellerId);
  const total = p.price + p.shipping;

  if (!canOpenCase(p)) {
    const why = p.caseId ? (
      <>
        You already have a return open for this item.{' '}
        <Link to={`/case/${p.caseId}`} className="link">
          View it
        </Link>
        .
      </>
    ) : p.status !== 'delivered' ? (
      <>
        You can start a return once the item is delivered.{' '}
        <Link to={`/order/${p.id}`} className="link">
          Track it
        </Link>
        .
      </>
    ) : returnBlocker(p) === 'window' ? (
      'The 30-day return window for this purchase has closed.'
    ) : returnBlocker(p) === 'sold' ? (
      'You’ve sold this item, so it can’t be returned.'
    ) : returnBlocker(p) === 'listed' ? (
      <>
        This item is listed for sale. End the listing first if you want to return it.{' '}
        <Link to="/sh/active" className="link">
          Your listings
        </Link>
        .
      </>
    ) : (
      'This purchase was already returned or refunded.'
    );
    return (
      <EmptyState
        page
        icon={<Info size={26} />}
        title="A return isn’t available"
        body={why}
        action={
          <Link to="/my/purchases" className="btn-secondary">
            Your purchases
          </Link>
        }
      />
    );
  }

  const shots = p.shots ?? [];
  const pickShot = (id: string) => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
    setPhoto((cur) => (cur === id ? null : id));
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast('That isn’t an image', undefined, 'error');
    try {
      const blob = await processImage(f);
      const pid = nextId('ev');
      await savePhoto(pid, blob);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhoto(pid);
      setPhotoUrl(URL.createObjectURL(blob));
    } catch {
      toast('Couldn’t read that image', undefined, 'error');
    }
  };

  const submit = () => {
    const e: typeof err = {};
    if (!reason) e.reason = 'Choose a reason.';
    if (reason && reason !== 'changed_mind' && details.trim().length < 10) e.details = 'Describe the problem in at least 10 characters.';
    setErr(e);
    if (Object.keys(e).length) {
      // the button sits below the form: bring the first problem into view and focus it
      const el = e.reason ? document.querySelector<HTMLElement>('#ret-reason [role="radio"]') : document.getElementById('ret-details');
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    const cid = openCase(p.id, reason!, details, photo ?? undefined);
    setBusy(false);
    if (!cid) return toast('Couldn’t open the return', 'Please try again.', 'error');
    toast('Return request sent', `${seller?.handle ?? 'The seller'} has been notified.`, 'success');
    nav(`/case/${cid}`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Breadcrumbs items={[{ label: 'My BotBay', to: '/my' }, { label: 'Purchases', to: '/my/purchases' }, { label: 'Return an item' }]} />
      <h1 className="text-3xl font-black tracking-tight">Return an item</h1>

      <section className="card flex gap-4 p-4">
        <ItemImage desc={purchaseCover(p)} alt="" className="h-20 w-20 shrink-0 rounded-lg" localOnly />
        <div className="min-w-0 text-sm">
          <div className="line-clamp-2 font-semibold">{p.title}</div>
          <div className="text-fg-3">
            Listed as {CONDITION_LABEL[p.condition]} · sold by {seller?.handle ?? 'seller'}
          </div>
          <div className="mt-1">
            You paid <strong>{money(total)}</strong> · {p.returns === '30d' ? '30-day returns accepted' : 'Seller doesn’t accept returns'}
          </div>
        </div>
      </section>

      {!p.unboxed && (
        <div className="flex items-start gap-3 rounded-2xl border border-bb-teal/30 bg-bb-teal/5 p-4 text-sm">
          <PackageOpen size={18} className="mt-0.5 shrink-0 text-bb-teal" />
          <div className="flex-1">
            You haven’t opened the package yet. Unbox and inspect it first so you know exactly what’s wrong.
            <Link to={`/unbox/${p.id}`} className="link ml-1 font-semibold">
              Unbox it now
            </Link>
          </div>
        </div>
      )}

      <section className="card p-5">
        <fieldset>
          <legend className="mb-3 text-lg font-bold">Why are you returning it?</legend>
          <div
            id="ret-reason"
            className="grid gap-2"
            role="radiogroup"
            aria-label="Return reason"
            aria-invalid={!!err.reason || undefined}
            aria-describedby={err.reason ? 'ret-reason-err' : undefined}
          >
            {REASONS.map((r) => (
              <button
                key={r}
                role="radio"
                aria-checked={reason === r}
                onClick={() => (setReason(r), setErr((x) => ({ ...x, reason: undefined })))}
                className={cx('rounded-xl border-2 p-3 text-left transition', reason === r ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line hover:border-fg-3')}
              >
                <div className="text-sm font-semibold">{CASE_REASON_LABEL[r]}</div>
                <div className="text-xs text-fg-3">{HINT[r]}</div>
              </button>
            ))}
          </div>
          {err.reason && (
            <p id="ret-reason-err" className="mt-2 text-sm font-medium text-bb-red" role="alert">
              {err.reason}
            </p>
          )}
        </fieldset>
        {reason === 'changed_mind' && (
          <div
            className={cx('mt-3 flex items-start gap-2 rounded-xl p-3 text-sm', p.returns === '30d' ? 'bg-surface-2 text-fg-2' : 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200')}
          >
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {p.returns === '30d'
              ? 'This seller accepts returns. For change-of-mind returns, return shipping is deducted from your refund.'
              : 'This seller doesn’t accept returns, so a change-of-mind return will almost certainly be declined. The BotBay Guarantee only covers items that aren’t as described.'}
          </div>
        )}
      </section>

      <section className="card space-y-4 p-5">
        <Field label="Tell the seller what’s wrong" htmlFor="ret-details" error={err.details} hint={`${details.length}/600`}>
          <textarea
            id="ret-details"
            className={cx('input min-h-28', err.details && 'input-error')}
            maxLength={600}
            value={details}
            onChange={(e) => (setDetails(e.target.value), setErr((x) => ({ ...x, details: undefined })))}
            placeholder="Be specific: what doesn’t match the listing?"
          />
        </Field>
        <div>
          <div className="label">Add a photo (optional)</div>
          {shots.length > 0 && (
            <div className="mb-3">
              <p id="ret-shots" className="mb-1.5 text-xs text-fg-2">
                Screenshots from your 3D inspection
              </p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="ret-shots">
                {shots.map((id, i) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={photo === id}
                    aria-label={`Inspection screenshot ${i + 1}`}
                    onClick={() => pickShot(id)}
                    className={cx('relative overflow-hidden rounded-xl ring-2 ring-offset-2 ring-offset-surface transition', photo === id ? 'ring-bb-teal' : 'ring-transparent hover:ring-line')}
                  >
                    <ItemImage desc={{ kind: 'upload', id }} alt="" className="h-20 w-28" localOnly />
                  </button>
                ))}
              </div>
            </div>
          )}
          {photoUrl ? (
            <div className="relative inline-block">
              <img src={photoUrl} alt="Your evidence photo" className="h-28 w-28 rounded-xl object-cover" />
              <button
                className="absolute -top-2 -right-2 grid h-6 w-6 place-items-center rounded-full bg-bb-ink text-white"
                onClick={() => {
                  URL.revokeObjectURL(photoUrl);
                  setPhoto(null);
                  setPhotoUrl(null);
                }}
                aria-label="Remove photo"
              >
                <X size={13} />
              </button>
            </div>
          ) : (
            <button className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
              <Camera size={14} /> Choose a photo
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <p className="mt-1 text-xs text-fg-3">
            {shots.length === 0 && 'Tip: take screenshots with the camera button while inspecting the item in 3D. '}Photos stay in this browser. They’re shown only to you in this simulation.
          </p>
        </div>
      </section>

      <section className="flex items-start gap-3 rounded-2xl bg-bb-violet/5 p-4 text-sm">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-bb-violet" />
        <div>
          <strong>BotBay Money Back Guarantee.</strong> If the seller doesn’t help, you can ask BotBay to step in. BotBay checks the item against the listing, so honest claims win and false claims are
          denied (and count against you).
        </div>
      </section>

      <div className="flex flex-wrap justify-end gap-2">
        <Link to={`/order/${p.id}`} className="btn-ghost">
          Cancel
        </Link>
        <button className="btn-primary" onClick={submit} disabled={busy}>
          Send return request
        </button>
      </div>
    </div>
  );
}
