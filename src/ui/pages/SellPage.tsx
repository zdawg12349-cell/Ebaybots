import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Boxes,
  Tag,
  Sparkles,
  AlertTriangle,
  Plus,
  X,
  Gavel,
  ShoppingCart,
  Truck,
  RotateCcw,
  Megaphone,
  Save,
  Trash2,
  CheckCircle2,
  Wand2,
  Info,
  BadgePercent,
  Award,
  RotateCw,
  HandHeart,
} from 'lucide-react';
import { useGame, simNow, toast } from '../../store/game';
import { getItem, getCategory, getSpecifics, CONDITIONS, CONDITION_LABEL, CONDITION_HELP, CONDITION_RANK, type Condition } from '../../catalog';
import { suggestPrice } from '../../pricing/engine';
import { dealOf } from '../../pricing/deals';
import { conditionGroup } from '../../pricing/history';
import { fairValue } from '../../pricing/market';
import { dealPullFor } from '../../bots/brain';
import { pickListings } from '../../search/query';
import { postageCost } from '../../shipping/shipping';
import { sellerFees, sellingLimits, FVF_RATE, TRP_DISCOUNT } from '../../economy/economy';
import { CHARITIES, CHARITY_PCTS, charityBoost, charityById, charitySplit } from '../../sell/charity';
import { mySellerLevel, TRP_HANDLING } from '../../sim/market';
import {
  emptySellForm,
  validateSellForm,
  createListing,
  saveDraft,
  deleteDraft,
  listableBlocker,
  AUCTION_DURATIONS,
  BIN_DURATION_DAYS,
  RELIST_TIMES,
  RELIST_DROPS,
  writeDescription,
  type SellErrors,
} from '../../sell/sell';
import { PROMO_PLANS } from '../../sell/promote';
import { sellFormFromInventory, fitTitle, scamLabel } from '../../inventory/inventory';
import { truthPhoto } from '../../images/photos';
import type { SellForm } from '../../store/types';
import { PhotoManager } from './sell/PhotoManager';
import { ItemImage } from '../components/ItemImage';
import { PriceChart, condFilterFor } from '../components/PriceChart';
import { BotCheck } from '../components/BotCheck';
import { Field, Toggle, EmptyState, InfoTip, Breadcrumbs, Modal } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx } from '../format';

const DUR_LABEL = (m: number) => (m < 60 ? `${m} min` : m < 1440 ? `${m / 60} hr` : `${m / 1440} day`);
const HANDLING = [1, 2, 5, 10];

function num(s: string): number {
  const v = Number(String(s).replace(/[$,\s]/g, ''));
  return Number.isFinite(v) ? v : 0;
}

function titleIdeas(f: SellForm): string[] {
  if (f.itemId === null) return [];
  const item = getItem(f.itemId);
  const specs = Object.fromEntries(getSpecifics(item));
  const c = (f.condition || 'USED') as Condition;
  const lead: Record<Condition, string> = { NEW_IN_BOX: 'NEW Sealed', NEW_OTHER: 'New Open Box', LIKE_NEW: 'Like New', USED: '', FAIR: '', PARTS: 'For Parts/Repair' };
  const tail: Record<Condition, string> = {
    NEW_IN_BOX: 'Brand New',
    NEW_OTHER: 'Unused',
    LIKE_NEW: 'Excellent Condition',
    USED: 'Tested Working',
    FAIR: 'Works, Heavy Wear',
    PARTS: 'As-Is Not Working',
  };
  const variant = item.variant.map(([, v]) => v).join(' ');
  const ideas = [
    `${lead[c]} ${item.name}`.trim(),
    `${item.brand} ${item.model} ${variant} - ${tail[c]}`,
    `${item.name}${specs['Release Year'] || specs.Year ? ` (${specs['Release Year'] ?? specs.Year})` : ''} ${tail[c]}`,
    `${item.brand} ${item.model} ${specs.Type ?? ''} ${variant} ${lead[c] || tail[c]}`,
  ].map((t) => fitTitle(t.replace(/\s+/g, ' ').trim()));
  return [...new Set(ideas)].filter((t) => t !== f.title).slice(0, 4);
}

function Section({ id, n, title, children, done }: { id: string; n: number; title: string; children: React.ReactNode; done?: boolean }) {
  return (
    <section id={id} className="card scroll-mt-28 p-5 sm:p-6" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="mb-4 flex items-center gap-2.5 text-lg font-bold">
        <span className={cx('grid h-7 w-7 place-items-center rounded-full text-xs font-black', done ? 'bg-bb-teal-600 text-white' : 'bg-surface-3 text-fg-2')}>
          {done ? <CheckCircle2 size={15} /> : n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The form without its photos, to compare against what was first loaded. */
const formSnapshot = (f: SellForm) => JSON.stringify({ ...f, photoIds: [] });

export default function SellPage() {
  const { draftId, invId, listingId } = useParams();
  const nav = useNavigate();
  const inventory = useGame((s) => s.inventory);
  const listings = useGame((s) => s.listings);
  const drafts = useGame((s) => s.drafts);
  const firstListing = useGame((s) => s.listings.length === 0);
  const vacation = useGame((s) => s.settings.vacation);
  const [form, setForm] = useState<SellForm | null>(null);
  const [curDraft, setCurDraft] = useState<string | undefined>(draftId);
  const [errors, setErrors] = useState<SellErrors>({});
  const [human, setHuman] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  useTitle('Sell an item');

  /* ── autosave: the form saves itself as a draft a moment after each change, and when the
     player leaves, so nothing typed is ever lost. Revising a live listing is not autosaved. ── */
  const pendingRef = useRef<{ form: SellForm; draftId?: string } | null>(null);
  const stopRef = useRef(false);
  const baselineRef = useRef('');
  const flushAutosave = (): string | undefined => {
    const p = pendingRef.current;
    pendingRef.current = null;
    if (!p || stopRef.current) return undefined;
    // the draft may have been deleted (here or in Seller Hub) since the save was scheduled
    const id = p.draftId && !useGame.getState().drafts.some((d) => d.id === p.draftId) ? undefined : p.draftId;
    return saveDraft(p.form, id);
  };
  const flushRef = useRef(flushAutosave);
  flushRef.current = flushAutosave;
  useEffect(() => () => void flushRef.current(), []);
  useEffect(() => {
    if (!form || !dirty || listingId || form.itemId === null) return;
    // just opening an item (and its automatic photos) isn't worth a draft; a real edit is
    if (!curDraft && formSnapshot(form) === baselineRef.current) return;
    pendingRef.current = { form, draftId: curDraft };
    const t = setTimeout(() => {
      const id = flushRef.current();
      if (id) {
        setCurDraft(id);
        setDirty(false);
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [form, dirty, curDraft, listingId]);

  // initialise from the route (again whenever it changes)
  useEffect(() => {
    flushRef.current(); // keep anything typed on the previous route
    stopRef.current = false;
    setCurDraft(draftId);
    if (draftId) {
      const d = useGame.getState().drafts.find((x) => x.id === draftId);
      setForm(d ? JSON.parse(JSON.stringify(d.data)) : null);
      setCurDraft(draftId);
    } else if (invId) {
      const inv = useGame.getState().inventory.find((x) => x.id === invId);
      setForm(inv ? sellFormFromInventory(inv) : null);
    } else if (listingId) {
      const L = useGame.getState().listings.find((x) => x.id === listingId);
      if (L) {
        const f = emptySellForm();
        Object.assign(f, {
          photoIds: [...L.photoIds],
          title: L.title,
          itemId: L.itemId,
          categoryId: L.categoryId,
          condition: L.condition,
          description: L.description,
          specifics: L.specifics.map((x) => [...x] as [string, string]),
          format: L.format,
          price: String(L.format === 'bin' ? L.price : Math.round(L.price * 1.6)),
          startPrice: String(L.format === 'auction' ? L.price : Math.max(1, Math.round(L.price * 0.6))),
          acceptOffers: L.acceptsOffers,
          freeShipping: L.shipping === 0,
          shippingCost: L.shipping ? String(L.shipping) : '',
          handlingMin: L.handlingMin,
          returns: L.returns,
          invId: L.invId,
          buyNow: L.format === 'auction' && L.buyNow ? String(L.buyNow) : '',
          autoRelist: L.relist ? L.relist.left + L.relist.done : 0,
          relistDrop: L.relist?.dropPct ?? 0,
          relistFloor: L.relist && L.relist.dropPct && L.relist.floor > 0.99 ? String(L.relist.floor) : '',
          charityId: L.charity?.id ?? '',
          charityPct: L.charity?.pct,
        });
        setForm(f);
      } else setForm(null);
    } else setForm(emptySellForm());
    setDirty(false);
    baselineRef.current = '';
  }, [draftId, invId, listingId]);
  // the form as first loaded, to tell a real edit from simply opening an item
  useEffect(() => {
    if (form && !baselineRef.current) baselineRef.current = formSnapshot(form);
  }, [form]);

  const inv = form?.invId ? inventory.find((i) => i.id === form.invId) : undefined;
  const item = form?.itemId != null ? getItem(form.itemId) : null;
  const available = inventory.filter((i) => !i.soldAt && !(i.listingId && listings.find((l) => l.id === i.listingId)?.status === 'active'));
  const now = simNow();
  const sp = useMemo(() => (item && form?.condition ? suggestPrice(item, form.condition as Condition, now) : null), [item?.id, form?.condition]); // eslint-disable-line react-hooks/exhaustive-deps
  const dealNote = useMemo(() => {
    if (!item || !form?.condition) return null;
    const c = form.condition as Condition;
    const pull = dealPullFor(item.id, c, now);
    if (pull === null) return null;
    const live = pickListings((L) => L.itemId === item.id && conditionGroup(L.condition) === conditionGroup(c) && !!dealOf(L, now), 1).length > 0;
    return { total: Math.round(pull * fairValue(item, c, now) * 100) / 100, live };
  }, [item?.id, form?.condition, Math.floor(now / 60000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = item ? postageCost(item, 1500) : 0;

  if (form === null)
    return (
      <EmptyState
        page
        title="Nothing to list"
        body="That draft or item no longer exists."
        action={
          <Link to="/sell" className="btn-primary">
            Start a new listing
          </Link>
        }
      />
    );

  const set = <K extends keyof SellForm>(k: K, v: SellForm[K]) => {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    setErrors((e) => ({ ...e, [k]: undefined, limits: undefined }));
    setDirty(true);
  };

  /* ── step 0: pick what you're selling ── */
  if (form.itemId === null || !inv) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <Breadcrumbs items={[{ label: 'Seller Hub', to: '/sh' }, { label: 'Create listing' }]} />
        <div>
          <h1 className="text-3xl font-black tracking-tight">What are you selling?</h1>
          <p className="mt-1 text-fg-2">Pick something you own: an item from your closet or something you bought and unboxed.</p>
        </div>
        {drafts.length > 0 && (
          <section className="card p-5">
            <h2 className="mb-3 font-bold">Continue a draft</h2>
            <ul className="divide-y divide-line">
              {drafts.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{d.data.title || 'Untitled draft'}</span>
                  <Link to={`/sell/draft/${d.id}`} className="btn-secondary btn-sm">
                    Continue
                  </Link>
                  <button className="btn-ghost btn-sm text-fg-3" onClick={() => deleteDraft(d.id)} aria-label="Delete draft">
                    <Trash2 size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {available.length === 0 ? (
          <EmptyState
            icon={<Boxes size={26} />}
            title="You have nothing to sell yet"
            body="Buy something (ideally a bargain!), unbox it, keep it, and it’ll show up here to resell."
            action={
              <Link to="/deals" className="btn-primary">
                Find a deal to flip
              </Link>
            }
          />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {available.map((i) => {
              const it = getItem(i.wrongItemId ?? i.itemId);
              const s = suggestPrice(it, i.condition, now);
              const scam = scamLabel(i);
              return (
                <li key={i.id}>
                  <button onClick={() => nav(`/sell/inventory/${i.id}`)} className="card group flex h-full w-full flex-col overflow-hidden text-left transition hover:-translate-y-0.5 hover:shadow-lg">
                    <ItemImage desc={truthPhoto(i)} alt="" className="aspect-[4/3] w-full" />
                    <div className="flex flex-1 flex-col gap-1 p-4">
                      <div className="text-xs font-semibold text-fg-3 uppercase">{i.source === 'closet' ? 'From your closet' : 'From a purchase'}</div>
                      <div className="line-clamp-2 font-semibold">{i.title}</div>
                      <div className="text-xs text-fg-2">
                        {CONDITION_LABEL[i.condition]}
                        {i.missing.length ? ` · missing ${i.missing.join(', ')}` : ''}
                      </div>
                      {scam && <div className="text-xs font-semibold text-bb-red">{scam}</div>}
                      <div className="mt-auto flex items-center justify-between pt-2 text-sm">
                        <span className="text-fg-3">
                          Sells for ~<strong className="text-fg">{money(s.mid)}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-bb-teal group-hover:underline">
                          <Tag size={14} /> Sell this
                        </span>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  /* ── the listing form ── */
  const cond = form.condition as Condition | '';
  const overstated = cond && inv && CONDITION_RANK[cond] > CONDITION_RANK[inv.condition];
  const priceNum = form.format === 'bin' ? num(form.price) : num(form.startPrice);
  // the prices automatic relist would use, one per relist
  const relistPlan: number[] = [];
  if (form.autoRelist && priceNum > 0) {
    const floor = form.relistDrop && num(form.relistFloor ?? '') >= 0.99 ? num(form.relistFloor ?? '') : 0.99;
    let p = priceNum;
    for (let k = 0; k < form.autoRelist; k++) {
      p = Math.round(Math.max(floor, Math.min(p, p * (1 - (form.relistDrop ?? 0) / 100))) * 100) / 100;
      relistPlan.push(p);
    }
  }
  const shipNum = form.freeShipping ? 0 : num(form.shippingCost);
  // Top Rated Plus: Top Rated sellers get 10% off the final value fee on fast-shipping listings with 30-day returns
  const trpLevel = mySellerLevel() === 'top';
  const trp = trpLevel && form.returns === '30d' && form.handlingMin <= TRP_HANDLING;
  const fees0 = sellerFees(priceNum, shipNum, 0, trp ? TRP_DISCOUNT : 0);
  // a charity listing gives its share away, and the fee is credited on that part
  const giving = form.charityId && charityById(form.charityId) && form.charityPct ? charitySplit(priceNum, shipNum, fees0.fvf, form.charityPct) : null;
  const fees = giving ? { ...fees0, fvf: giving.fvf, net: fees0.net + fees0.fvf - giving.fvf - giving.donation } : fees0;
  const net = fees.net - label;
  const lim = sellingLimits();
  const activeCount = listings.filter((l) => l.status === 'active').length;
  const cat = getCategory(form.categoryId || item!.categoryId);
  const parent = cat?.parentId ? getCategory(cat.parentId) : undefined;
  const catOptions = [item!.categoryId, ...(parent?.children ?? []).filter((c) => c !== item!.categoryId).slice(0, 3)];
  const ideas = titleIdeas(form);
  const scam = scamLabel(inv);
  const done = {
    photos: form.photoIds.length > 0,
    title: form.title.trim().length >= 6,
    category: !!form.categoryId,
    condition: !!form.condition,
    description: form.description.trim().length >= 10,
    price: form.format === 'bin' ? num(form.price) >= 0.99 : num(form.startPrice) >= 0.99,
  };

  /** Check the form; if it's complete, show the review step, otherwise take the player to the first problem. */
  const review = () => {
    const e = validateSellForm(form);
    const blocked = listableBlocker(form.invId);
    if (blocked) e.limits = blocked;
    if (firstListing && !human) e.limits = e.limits ?? 'Please confirm you’re not a bot (BotCheck) before your first listing.';
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      // bring the first problem into view and put the keyboard focus on its field
      const el = document.getElementById(`sell-${first}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const visible = (x: HTMLElement) => x.getClientRects().length > 0 && !x.hasAttribute('disabled');
      const pick = (sel: string) => (el ? [...el.querySelectorAll<HTMLElement>(sel)].find(visible) : undefined);
      const field = el?.matches('input, textarea, select, button') ? el : (pick('input, textarea, select, [role="radio"]') ?? pick('button'));
      field?.focus({ preventScroll: true });
      return;
    }
    setReviewing(true);
  };

  const post = () => {
    pendingRef.current = null;
    const r = createListing(form, curDraft);
    if (!r.ok) {
      setReviewing(false);
      setErrors(r.errors ?? {});
      return;
    }
    stopRef.current = true;
    toast('Your item is listed!', 'Bots can find it right away. Watch for offers, questions and bids.', 'success', `/itm/${r.id}`);
    nav(`/itm/${r.id}`);
  };

  const onSaveDraft = () => {
    pendingRef.current = null;
    const id = saveDraft(form, curDraft);
    setCurDraft(id);
    setDirty(false);
    toast('Draft saved', 'Find it in Seller Hub → Drafts.', 'success');
  };

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Seller Hub', to: '/sh' }, { label: 'Create listing' }]} />
      <div className="mt-2 mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Complete your listing</h1>
          <p className="text-sm text-fg-2">
            Selling: <strong>{inv.title}</strong>{' '}
            <button className="link ml-1" onClick={() => nav('/sell')}>
              Change
            </button>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!listingId && <span className="text-xs text-fg-3">Changes save automatically</span>}
          <button className="btn-secondary btn-sm" onClick={onSaveDraft} disabled={!dirty && !!curDraft}>
            <Save size={14} /> {curDraft && !dirty ? 'Draft saved' : 'Save draft'}
          </button>
          {curDraft && (
            <button
              className="btn-ghost btn-sm text-fg-3"
              onClick={() => {
                pendingRef.current = null;
                stopRef.current = true;
                deleteDraft(curDraft);
                toast('Draft deleted');
                nav('/sell');
              }}
            >
              <Trash2 size={14} /> Delete draft
            </button>
          )}
        </div>
      </div>
      {vacation && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          <Info size={16} className="mt-0.5 shrink-0" /> Vacation mode is on: new listings stay hidden from buyers until you turn it off in Settings.
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Section id="sell-photos" n={1} title="Photos" done={done.photos}>
            <PhotoManager ids={form.photoIds} onChange={(ids) => set('photoIds', ids)} inv={inv} autoPhotograph={!!invId && !draftId} />
            {!form.photoIds.length && <p className="mt-2 text-xs text-fg-3">No photos? We’ll use a stock photo, but buyers trust real photos more and listings with them sell faster.</p>}
          </Section>

          <Section id="sell-title" n={2} title="Title" done={done.title}>
            <Field label="Item title" htmlFor="sell-title-in" error={errors.title} hint={`${form.title.length}/80`}>
              <input id="sell-title-in" className={cx('input', errors.title && 'input-error')} value={form.title} maxLength={80} onChange={(e) => set('title', e.target.value)} />
            </Field>
            {ideas.length > 0 && (
              <div className="mt-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-fg-3">
                  <Sparkles size={13} className="text-bb-violet" /> Title suggestions
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ideas.map((t) => (
                    <button key={t} className="chip text-left text-xs" onClick={() => set('title', t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </Section>

          <Section id="sell-categoryId" n={3} title="Category" done={done.category}>
            <fieldset>
              <legend className="sr-only">Category</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {catOptions.map((cid, i) => {
                  const c = getCategory(cid);
                  const p = c?.parentId ? getCategory(c.parentId) : undefined;
                  const on = (form.categoryId || item!.categoryId) === cid;
                  return (
                    <button
                      key={cid}
                      onClick={() => set('categoryId', cid)}
                      aria-pressed={on}
                      className={cx('rounded-xl border-2 p-3 text-left transition', on ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line hover:border-fg-3')}
                    >
                      <div className="text-xs text-fg-3">{p?.name}</div>
                      <div className="text-sm font-semibold">{c?.name}</div>
                      {i === 0 && <div className="mt-0.5 text-[11px] font-semibold text-bb-teal">Suggested: best match for this item</div>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </Section>

          <Section id="sell-condition" n={4} title="Condition" done={done.condition}>
            {inv.source === 'purchase' && (
              <p className="mb-3 text-sm text-fg-2">
                When you unboxed it, this item was <strong>{CONDITION_LABEL[inv.condition]}</strong>
                {inv.missing.length ? ` and missing ${inv.missing.join(', ')}` : ''}.
              </p>
            )}
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Condition">
              {CONDITIONS.map((c) => (
                <button
                  key={c}
                  role="radio"
                  aria-checked={cond === c}
                  onClick={() => set('condition', c)}
                  className={cx('rounded-xl border-2 p-3 text-left transition', cond === c ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line hover:border-fg-3')}
                >
                  <div className="flex items-center justify-between text-sm font-semibold">
                    {CONDITION_LABEL[c]}
                    {inv.condition === c && <span className="badge bg-surface-3 text-fg-2">Actual</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-fg-3">{CONDITION_HELP[c]}</div>
                </button>
              ))}
            </div>
            {errors.condition && <p className="mt-2 text-sm text-bb-red">{errors.condition}</p>}
            {overstated && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" role="alert">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  Your item is really <strong>{CONDITION_LABEL[inv.condition]}</strong>. Listing it as better than it is will likely get a “not as described” return, a refund from your balance, and
                  negative feedback.
                </span>
              </div>
            )}
            {scam && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-bb-red dark:bg-red-500/10" role="alert">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <span>
                  This item is a <strong>{scam.toLowerCase()}</strong>. Selling it as genuine breaks BotBay rules: buyers will open claims and the Guarantee sides with them. Say what it really is in
                  the title and description.
                </span>
              </div>
            )}
          </Section>

          <Section id="sell-description" n={5} title="Description" done={done.description}>
            <Field label="Describe your item" htmlFor="sell-desc" error={errors.description} hint={`${form.description.length}/2000`}>
              <textarea
                id="sell-desc"
                className={cx('input min-h-36', errors.description && 'input-error')}
                maxLength={2000}
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="Condition details, what’s included, any flaws…"
              />
            </Field>
            <button className="btn-ghost btn-sm mt-2" onClick={() => set('description', writeDescription(form, inv))}>
              <Wand2 size={14} /> Write it for me
            </button>
            {form.description.trim().length > 0 && form.description.trim().length < 40 && (
              <p className="mt-1 text-xs text-bb-orange">Short, vague descriptions make buyers nervous and get fewer bids.</p>
            )}
          </Section>

          <Section id="sell-specifics" n={6} title="Item specifics">
            <div className="space-y-2">
              {form.specifics.map(([k, v], i) => (
                <div key={i} className="flex gap-2">
                  <input
                    className="input w-2/5"
                    value={k}
                    aria-label={`Specific ${i + 1} name`}
                    onChange={(e) => set('specifics', form.specifics.map((x, j) => (j === i ? [e.target.value, x[1]] : x)) as [string, string][])}
                  />
                  <input
                    className="input flex-1"
                    value={v}
                    aria-label={`Specific ${i + 1} value`}
                    onChange={(e) => set('specifics', form.specifics.map((x, j) => (j === i ? [x[0], e.target.value] : x)) as [string, string][])}
                  />
                  <button
                    className="rounded-lg p-2 text-fg-3 hover:bg-surface-2 hover:text-bb-red"
                    onClick={() =>
                      set(
                        'specifics',
                        form.specifics.filter((_, j) => j !== i),
                      )
                    }
                    aria-label={`Remove ${k || 'specific'}`}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
              <button className="btn-ghost btn-sm" onClick={() => set('specifics', [...form.specifics, ['', '']])} disabled={form.specifics.length >= 20}>
                <Plus size={14} /> Add a specific
              </button>
            </div>
          </Section>

          <Section id="sell-price" n={7} title="Pricing" done={done.price}>
            <div className="mb-4 inline-flex rounded-xl bg-surface-2 p-1" role="tablist" aria-label="Format">
              {(
                [
                  ['bin', 'Buy It Now', ShoppingCart],
                  ['auction', 'Auction', Gavel],
                ] as const
              ).map(([v, l, I]) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={form.format === v}
                  onClick={() => set('format', v)}
                  className={cx('inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition', form.format === v ? 'bg-surface text-fg shadow' : 'text-fg-3 hover:text-fg')}
                >
                  <I size={15} /> {l}
                </button>
              ))}
            </div>
            {form.format === 'bin' ? (
              <div className="space-y-4">
                <Field label="Buy It Now price" htmlFor="sell-price-in" error={errors.price} hint={`Listed for ${BIN_DURATION_DAYS} days or until it sells`}>
                  <PriceInput id="sell-price-in" value={form.price} onChange={(v) => set('price', v)} error={!!errors.price} />
                </Field>
                <Toggle
                  id="sell-offers"
                  checked={form.acceptOffers}
                  onChange={(v) => set('acceptOffers', v)}
                  label="Allow offers"
                  description="Bots can send Best Offers; you accept, decline or counter."
                />
                {form.acceptOffers && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label={
                        <span className="inline-flex items-center gap-1">
                          Auto-accept offers at or above <InfoTip text="Offers at or above this amount are accepted instantly." />
                        </span>
                      }
                      htmlFor="sell-autoAccept"
                      error={errors.autoAccept}
                    >
                      <PriceInput id="sell-autoAccept" value={form.autoAccept} onChange={(v) => set('autoAccept', v)} error={!!errors.autoAccept} placeholder="Optional" />
                    </Field>
                    <Field
                      label={
                        <span className="inline-flex items-center gap-1">
                          Auto-decline offers below <InfoTip text="Lowball offers below this amount are declined automatically." />
                        </span>
                      }
                      htmlFor="sell-autoDecline"
                      error={errors.autoDecline}
                    >
                      <PriceInput id="sell-autoDecline" value={form.autoDecline} onChange={(v) => set('autoDecline', v)} error={!!errors.autoDecline} placeholder="Optional" />
                    </Field>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Starting bid" htmlFor="sell-startPrice" error={errors.startPrice}>
                    <PriceInput id="sell-startPrice" value={form.startPrice} onChange={(v) => set('startPrice', v)} error={!!errors.startPrice} />
                  </Field>
                  <Field
                    label={
                      <span className="inline-flex items-center gap-1">
                        Reserve price <InfoTip text="The lowest price you’ll accept. Hidden from bidders. If bidding doesn’t reach it, the item doesn’t sell." />
                      </span>
                    }
                    htmlFor="sell-reserve"
                    error={errors.reserve}
                  >
                    <PriceInput id="sell-reserve" value={form.reserve} onChange={(v) => set('reserve', v)} error={!!errors.reserve} placeholder="Optional" />
                  </Field>
                </div>
                <Field
                  label={
                    <span className="inline-flex items-center gap-1">
                      Buy It Now price <InfoTip text="Lets a buyer skip the bidding and buy at this price. It disappears as soon as someone bids. Must be at least 30% above the starting bid." />
                    </span>
                  }
                  htmlFor="sell-buyNow"
                  error={errors.buyNow}
                  hint="Optional. Disappears after the first bid."
                >
                  <PriceInput id="sell-buyNow" value={form.buyNow ?? ''} onChange={(v) => set('buyNow', v)} error={!!errors.buyNow} placeholder="Optional" />
                </Field>
                <fieldset id="sell-durationMin">
                  <legend className="label">Duration (simulated time)</legend>
                  <div className="flex flex-wrap gap-2">
                    {AUCTION_DURATIONS.map((d) => (
                      <button key={d} className={cx('chip', form.durationMin === d && 'chip-on')} aria-pressed={form.durationMin === d} onClick={() => set('durationMin', d)}>
                        {DUR_LABEL(d)}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-fg-3">Short auctions create urgency; longer ones reach more bidders. Expect snipers in the last seconds.</p>
                </fieldset>
              </div>
            )}
            <fieldset id="sell-autoRelist" className="mt-5 rounded-2xl border border-line p-4">
              <legend className="px-1 text-sm font-bold">
                <span className="inline-flex items-center gap-1.5">
                  <RotateCw size={14} className="text-fg-3" /> Automatic relist
                </span>
              </legend>
              <p className="mb-3 text-xs text-fg-3">
                If it ends without selling, put it straight back up with the same photos, title and description. Relisted items start over with no views or watchers.
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Relist if it doesn’t sell" htmlFor="sell-relistTimes" error={errors.autoRelist}>
                  <select id="sell-relistTimes" className="input" value={form.autoRelist ?? 0} onChange={(e) => set('autoRelist', Number(e.target.value))}>
                    {RELIST_TIMES.map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? 'Don’t relist' : `Up to ${n} time${n === 1 ? '' : 's'}`}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={`Lower the ${form.format === 'bin' ? 'price' : 'starting bid'} each time`} htmlFor="sell-relistDrop" error={errors.relistDrop}>
                  <select id="sell-relistDrop" className="input" disabled={!form.autoRelist} value={form.relistDrop ?? 0} onChange={(e) => set('relistDrop', Number(e.target.value))}>
                    {RELIST_DROPS.map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? 'Keep the same price' : `By ${n}%`}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="But never below" htmlFor="sell-relistFloor" error={errors.relistFloor} hint={form.autoRelist && form.relistDrop ? 'Optional' : undefined}>
                  <PriceInput
                    id="sell-relistFloor"
                    value={form.relistFloor ?? ''}
                    onChange={(v) => set('relistFloor', v)}
                    error={!!errors.relistFloor}
                    placeholder="Optional"
                    disabled={!form.autoRelist || !form.relistDrop}
                  />
                </Field>
              </div>
              {!!form.autoRelist && relistPlan.length > 0 && (
                <p className="mt-3 text-xs text-fg-2" aria-live="polite">
                  If it keeps not selling: {relistPlan.map((p) => money(p)).join(' → ')}
                </p>
              )}
            </fieldset>
            <fieldset id="sell-charityId" className="mt-5 rounded-2xl border border-line p-4">
              <legend className="px-1 text-sm font-bold">
                <span className="inline-flex items-center gap-1.5">
                  <HandHeart size={14} className="text-pink-600" /> Donate to charity
                </span>
              </legend>
              <p className="mb-3 text-xs text-fg-2">
                Give part of the sale price to a charity. Charity listings get a badge, more views, and buyers pay a little more ({Math.round(charityBoost(0.1) * 100)}% at 10%, up to{' '}
                {Math.round(charityBoost(1) * 100)}% at 100%), but always less than you give, so it never makes money. The final value fee is credited on the donated part.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Charity" htmlFor="sell-charity" error={errors.charityId}>
                  <select
                    id="sell-charity"
                    className="input"
                    value={form.charityId ?? ''}
                    onChange={(e) => (set('charityId', e.target.value), !form.charityPct && e.target.value && set('charityPct', 0.1))}
                  >
                    <option value="">No donation</option>
                    {CHARITIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Share of the sale price" htmlFor="sell-charityPct">
                  <select id="sell-charityPct" className="input" disabled={!form.charityId} value={form.charityPct ?? 0.1} onChange={(e) => set('charityPct', Number(e.target.value))}>
                    {CHARITY_PCTS.map((p) => (
                      <option key={p} value={p}>
                        {Math.round(p * 100)}%
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {form.charityId && charityById(form.charityId) && (
                <p className="mt-2 text-xs text-fg-2">
                  {charityById(form.charityId)!.name} {charityById(form.charityId)!.cause}.{giving && priceNum > 0 ? ` At this price you’d give ${money(giving.donation)}.` : ''}
                </p>
              )}
            </fieldset>
            {sp && (
              <div className="mt-5 rounded-2xl border border-line p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-sm font-bold">
                    <Sparkles size={15} className="text-bb-violet" /> Suggested price
                  </div>
                  <span className="text-xs text-fg-3">From recent sold {CONDITION_LABEL[cond as Condition].toLowerCase()} comps</span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ['Quick sale', sp.quick],
                      ['Low', sp.low],
                      ['Recommended', sp.mid],
                      ['High', sp.high],
                    ] as const
                  ).map(([l, v]) => (
                    <button
                      key={l}
                      onClick={() => (form.format === 'bin' ? set('price', String(Math.round(v * 100) / 100)) : set('startPrice', String(Math.max(0.99, Math.round(v * 0.6)))))}
                      className={cx('rounded-xl border-2 p-2 text-center transition hover:border-bb-teal', l === 'Recommended' ? 'border-bb-teal/50 bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line')}
                    >
                      <div className="text-[11px] text-fg-3">{l}</div>
                      <div className="font-bold tabular-nums">{money(v)}</div>
                    </button>
                  ))}
                </div>
                {dealNote && (
                  <div role="note" aria-label="Daily Deals notice" className="mt-3 flex gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
                    <BadgePercent size={16} className="shrink-0" />
                    <span>
                      {dealNote.live ? 'This item is on Daily Deals right now' : 'This item was just on Daily Deals'} for about <strong>{money(dealNote.total)}</strong> with shipping. Shoppers compare
                      prices, so they won’t pay much more than that for yours{' '}
                      {dealNote.live ? 'while the deal lasts, and prices take about a week to recover after it ends' : 'until prices recover over the next few days'}.
                    </span>
                  </div>
                )}
                <div className="mt-4">
                  <PriceChart item={item!} defaultCond={condFilterFor(cond as Condition)} listingPrice={priceNum || undefined} height={200} compact />
                </div>
                <Link to={`/sh/research?item=${item!.id}`} className="link mt-2 inline-block text-xs">
                  Open in Product Research →
                </Link>
              </div>
            )}
          </Section>

          <Section id="sell-shippingCost" n={8} title="Shipping">
            <div className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  onClick={() => set('freeShipping', true)}
                  aria-pressed={form.freeShipping}
                  className={cx('rounded-xl border-2 p-3 text-left', form.freeShipping ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line')}
                >
                  <div className="text-sm font-semibold">Free shipping</div>
                  <div className="text-xs text-fg-3">More views and a “Free shipping” badge. You pay for the label.</div>
                </button>
                <button
                  onClick={() => set('freeShipping', false)}
                  aria-pressed={!form.freeShipping}
                  className={cx('rounded-xl border-2 p-3 text-left', !form.freeShipping ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line')}
                >
                  <div className="text-sm font-semibold">Buyer pays shipping</div>
                  <div className="text-xs text-fg-3">Charge a flat shipping cost.</div>
                </button>
              </div>
              {!form.freeShipping && (
                <Field label="Shipping cost" htmlFor="sell-ship" error={errors.shippingCost} hint={`Typical label for this item: ~${money(label)}`}>
                  <PriceInput id="sell-ship" value={form.shippingCost} onChange={(v) => set('shippingCost', v)} error={!!errors.shippingCost} />
                </Field>
              )}
              <fieldset>
                <legend className="label">Handling time</legend>
                <div className="flex flex-wrap gap-2">
                  {HANDLING.map((h) => (
                    <button key={h} className={cx('chip', form.handlingMin === h && 'chip-on')} aria-pressed={form.handlingMin === h} onClick={() => set('handlingMin', h)}>
                      {h} min
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-fg-3">Ship within this time after a sale or your seller rating takes a hit.</p>
              </fieldset>
              <div
                role="note"
                aria-label="Top Rated Plus"
                className={cx('flex gap-2 rounded-xl p-3 text-xs', trp ? 'bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/15 dark:text-violet-200' : 'bg-surface-2 text-fg-2')}
              >
                <Award size={15} className="shrink-0" />
                <span>
                  {trp ? (
                    <>
                      <strong>Top Rated Plus:</strong> this listing gets the badge, a little more trust from buyers and 10% off the final value fee.
                    </>
                  ) : trpLevel ? (
                    <>
                      <strong>Top Rated Plus:</strong> offer 30-day returns and handling of {TRP_HANDLING} min or less to get the badge and 10% off the final value fee.
                    </>
                  ) : (
                    <>
                      <strong>Top Rated Plus</strong> is for Top Rated sellers: listings with 30-day returns and handling of {TRP_HANDLING} min or less get a badge and 10% off the final value fee.{' '}
                      <Link to="/sh/performance" className="link">
                        See your progress
                      </Link>
                      .
                    </>
                  )}
                </span>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-fg-3">
                <Truck size={13} /> Estimated label cost: {money(label)} (bought when you ship).
              </p>
            </div>
          </Section>

          <Section id="sell-returns" n={9} title="Returns">
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ['30d', '30-day returns', 'Buyers trust it more. Buyer pays return shipping for “changed my mind”.'],
                  ['none', 'No returns', 'Buyers can still return items that aren’t as described (BotBay Guarantee).'],
                ] as const
              ).map(([v, l, d]) => (
                <button
                  key={v}
                  onClick={() => set('returns', v)}
                  aria-pressed={form.returns === v}
                  className={cx('rounded-xl border-2 p-3 text-left', form.returns === v ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line')}
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <RotateCcw size={14} /> {l}
                  </div>
                  <div className="text-xs text-fg-3">{d}</div>
                </button>
              ))}
            </div>
          </Section>

          <Section id="sell-promote" n={10} title="Promotion (optional)">
            <p className="flex items-start gap-2 text-sm text-fg-2">
              <Megaphone size={16} className="mt-0.5 shrink-0 text-bb-violet" />
              <span>
                Want more buyers to see it? Once it’s listed you can buy a promotion package ({PROMO_PLANS.map((p) => money(p.price)).join(', ')}) from the listing page or Seller Hub → Marketing. You
                pay once, up front; there’s no fee when it sells.
              </span>
            </p>
          </Section>

          {firstListing && (
            <section className="card p-5 sm:p-6" id="sell-botcheck">
              <h2 className="mb-1 text-lg font-bold">Quick check before your first listing</h2>
              <p className="mb-3 text-sm text-fg-2">Everyone else here is a bot, so we need to make sure you aren’t one too.</p>
              <BotCheck verified={human} onVerified={() => setHuman(true)} />
            </section>
          )}
        </div>

        {/* summary */}
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="card space-y-4 p-5">
            <div className="flex gap-3">
              <ItemImage desc={form.photoIds[0] ? { kind: 'upload', id: form.photoIds[0] } : truthPhoto(inv)} alt="" className="h-16 w-16 shrink-0 rounded-lg" />
              <div className="min-w-0">
                <div className="line-clamp-2 text-sm font-semibold">{form.title || 'Untitled'}</div>
                <div className="text-xs text-fg-3">{cond ? CONDITION_LABEL[cond] : 'No condition yet'}</div>
              </div>
            </div>
            <ul className="space-y-1 text-sm">
              {(
                [
                  ['Photos', done.photos, 'sell-photos'],
                  ['Title', done.title, 'sell-title'],
                  ['Category', done.category || !!item, 'sell-categoryId'],
                  ['Condition', done.condition, 'sell-condition'],
                  ['Description', done.description, 'sell-description'],
                  ['Price', done.price, 'sell-price'],
                ] as const
              ).map(([l, ok, id]) => (
                <li key={l}>
                  <button
                    className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-surface-2"
                    onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  >
                    <CheckCircle2 size={15} className={ok ? 'text-bb-teal' : 'text-fg-3/40'} /> <span className={ok ? '' : 'text-fg-3'}>{l}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-fg-2">{form.format === 'bin' ? 'Price' : 'Starting bid'}</span>
                <span className="tabular-nums">{money(priceNum)}</span>
              </div>
              {shipNum > 0 && (
                <div className="flex justify-between">
                  <span className="text-fg-2">Shipping charged</span>
                  <span className="tabular-nums">{money(shipNum)}</span>
                </div>
              )}
              <div className="flex justify-between text-fg-2">
                <span>Final value fee ({trp ? `${Math.round(FVF_RATE * 100 * (1 - TRP_DISCOUNT) * 10) / 10}%, Top Rated Plus` : `${Math.round(FVF_RATE * 100)}%`})</span>
                <span className="tabular-nums">−{money(fees.fvf)}</span>
              </div>
              {giving && (
                <div className="flex justify-between text-fg-2">
                  <span>Donation ({Math.round((form.charityPct ?? 0) * 100)}%)</span>
                  <span className="tabular-nums">−{money(giving.donation)}</span>
                </div>
              )}
              <div className="flex justify-between text-fg-2">
                <span>Shipping label (est.)</span>
                <span className="tabular-nums">−{money(label)}</span>
              </div>
              <div className="flex justify-between border-t border-line pt-1 font-bold">
                <span>You’d earn {form.format === 'auction' ? '(at start bid)' : ''}</span>
                <span className={cx('tabular-nums', net < 0 && 'text-bb-red')}>{money(net)}</span>
              </div>
              {inv.costBasis > 0 && (
                <div className={cx('text-right text-xs font-semibold', net - inv.costBasis >= 0 ? 'text-bb-green' : 'text-bb-red')}>
                  {net - inv.costBasis >= 0 ? 'Profit' : 'Loss'} vs. what you paid ({money(inv.costBasis)}): {money(net - inv.costBasis)}
                </div>
              )}
            </div>
            {errors.limits && (
              <div className="rounded-xl bg-red-50 p-3 text-xs font-medium text-bb-red dark:bg-red-500/10" role="alert">
                {errors.limits}
              </div>
            )}
            {Object.keys(errors).filter((k) => errors[k as keyof SellErrors]).length > 0 && !errors.limits && (
              <div className="rounded-xl bg-red-50 p-3 text-xs font-medium text-bb-red dark:bg-red-500/10" role="alert">
                Fix the highlighted fields to list your item.
              </div>
            )}
            <button className="btn-primary btn-lg w-full" onClick={review}>
              Review listing
            </button>
            <p className="text-center text-[11px] text-fg-3">
              Selling limits: {activeCount}/{lim.items} active listings, up to {money(lim.amount)} total. No insertion fees.
            </p>
          </div>
        </aside>
      </div>

      <Modal
        open={reviewing}
        onClose={() => setReviewing(false)}
        title="Review your listing"
        size="lg"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setReviewing(false)}>
              Edit listing
            </button>
            <button className="btn-primary" onClick={post} data-autofocus>
              Post listing
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex gap-4">
            <ItemImage desc={form.photoIds[0] ? { kind: 'upload', id: form.photoIds[0] } : truthPhoto(inv)} alt="" className="h-24 w-24 shrink-0 rounded-xl" />
            <div className="min-w-0">
              <div className="line-clamp-2 font-bold">{form.title}</div>
              <div className="mt-0.5 text-sm text-fg-2">
                {cond ? CONDITION_LABEL[cond] : ''} · {cat?.name}
              </div>
              <div className="mt-1 text-xs text-fg-3">
                {form.photoIds.length > 0 ? `${form.photoIds.length} photo${form.photoIds.length === 1 ? '' : 's'}` : 'No photos: buyers will see a studio render of this item'}
                {form.specifics.length > 0 && ` · ${form.specifics.length} item specifics`}
              </div>
            </div>
          </div>
          <dl className="divide-y divide-line rounded-2xl border border-line text-sm">
            {(
              [
                [
                  'Format',
                  form.format === 'bin'
                    ? `Buy It Now, ${money(num(form.price))}${form.acceptOffers ? ' · accepts offers' : ''}`
                    : `Auction from ${money(num(form.startPrice))}${num(form.reserve) > 0 ? ` · reserve ${money(num(form.reserve))}` : ''} · ${DUR_LABEL(form.durationMin)}`,
                ],
                ...(form.format === 'bin' && form.acceptOffers && (num(form.autoAccept) > 0 || num(form.autoDecline) > 0)
                  ? [
                      [
                        'Offers',
                        [num(form.autoAccept) > 0 && `auto-accept at ${money(num(form.autoAccept))}+`, num(form.autoDecline) > 0 && `auto-decline under ${money(num(form.autoDecline))}`]
                          .filter(Boolean)
                          .join(' · '),
                      ] as [string, string],
                    ]
                  : []),
                ['Shipping', `${form.freeShipping ? 'Free shipping' : `Buyer pays ${money(shipNum)}`} · ships within ${form.handlingMin} min`],
                ['Returns', form.returns === '30d' ? '30-day returns' : 'No returns'],
                ...(form.autoRelist
                  ? [
                      [
                        'Automatic relist',
                        `Up to ${form.autoRelist} time${form.autoRelist === 1 ? '' : 's'}${form.relistDrop ? `, ${form.relistDrop}% lower each time (lowest ${money(relistPlan[relistPlan.length - 1] ?? 0)})` : ''}`,
                      ] as [string, string],
                    ]
                  : []),
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
                <dt className="text-fg-2">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-2xl bg-surface-2 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-fg-2">Final value fee ({trp ? `${Math.round(FVF_RATE * 100 * (1 - TRP_DISCOUNT) * 10) / 10}%, Top Rated Plus` : `${Math.round(FVF_RATE * 100)}%`})</span>
              <span className="tabular-nums">−{money(fees.fvf)}</span>
            </div>
            {giving && (
              <div className="flex justify-between">
                <span className="text-fg-2">Donation ({Math.round((form.charityPct ?? 0) * 100)}%)</span>
                <span className="tabular-nums">−{money(giving.donation)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-fg-2">Shipping label (est.)</span>
              <span className="tabular-nums">−{money(label)}</span>
            </div>
            <div className="mt-1 flex justify-between border-t border-line pt-1 font-bold">
              <span>You’d earn {form.format === 'auction' ? '(at start bid)' : ''}</span>
              <span className={cx('tabular-nums', net < 0 && 'text-bb-red')}>{money(net)}</span>
            </div>
          </div>
          <p className="text-xs text-fg-3">Once it’s posted, bots can find it in search straight away. You can revise the price or end the listing from Seller Hub.</p>
        </div>
      </Modal>
    </div>
  );
}

function PriceInput({ id, value, onChange, error, placeholder, disabled }: { id: string; value: string; onChange: (v: string) => void; error?: boolean; placeholder?: string; disabled?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3">$</span>
      <input
        id={id}
        className={cx('input pl-7 tabular-nums', error && 'input-error')}
        inputMode="decimal"
        value={value}
        placeholder={placeholder ?? '0.00'}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))}
      />
    </div>
  );
}
