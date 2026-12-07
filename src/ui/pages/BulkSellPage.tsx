import { useMemo, useRef, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Layers, Camera, CheckCircle2, AlertTriangle, Loader2, Boxes } from 'lucide-react';
import { useGame, nextId, toast } from '../../store/game';
import { CONDITION_SHORT } from '../../catalog';
import { sellerFees, sellingLimits, TRP_DISCOUNT } from '../../economy/economy';
import { mySellerLevel, TRP_HANDLING } from '../../sim/market';
import { bulkCandidates, bulkShipping, listInBulk, BULK_DEFAULTS, type BulkOptions, type BulkResult } from '../../sell/bulk';
import { RELIST_TIMES, RELIST_DROPS } from '../../sell/sell';
import { postageCost } from '../../shipping/shipping';
import { savePhoto } from '../../lib/persist';
import { renderAngles } from '../../render/renderService';
import { truthPhoto } from '../../images/photos';
import type { InventoryItem } from '../../store/types';
import type { Angle } from '../../render/spec';
import { ItemImage } from '../components/ItemImage';
import { BotCheck } from '../components/BotCheck';
import { Breadcrumbs, EmptyState, Field, Toggle } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx } from '../format';

type Preset = 'quick' | 'mid' | 'high';
const PRESET_LABEL: Record<Preset, string> = { quick: 'Quick sale', mid: 'Recommended', high: 'High' };

/** Photograph an inventory item in the 3D studio (three angles), as the Sell form does. Empty if the browser can't render. */
async function studioPhotos(inv: InventoryItem): Promise<string[]> {
  const base = truthPhoto(inv, 'hero');
  if (base.kind !== 'render') return [];
  const { angle: _a, ...spec } = base.spec; // eslint-disable-line @typescript-eslint/no-unused-vars
  const blobs = await renderAngles({ ...spec, style: 'home', size: 1100, unit: spec.unit }, ['hero', 'front', 'side'] as Angle[]);
  const ids: string[] = [];
  for (const b of blobs) {
    const id = nextId('ph');
    await savePhoto(id, b);
    ids.push(id);
  }
  return ids;
}

export default function BulkSellPage() {
  useTitle('List in bulk');
  const firstListing = useGame((s) => s.listings.length === 0);
  const activeCount = useGame((s) => s.listings.filter((l) => l.status === 'active').length);
  const activeValue = useGame((s) => s.listings.filter((l) => l.status === 'active').reduce((a, l) => a + l.price, 0));
  useGame((s) => s.inventory);
  const rows = useMemo(() => bulkCandidates(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = rows.filter((r) => !r.blocker);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(ok.map((r) => r.inv.id)));
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(ok.map((r) => [r.inv.id, String(Math.round(r.range.mid))])));
  const [opts, setOpts] = useState<BulkOptions>(BULK_DEFAULTS);
  const [photos, setPhotos] = useState(true);
  const [human, setHuman] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<BulkResult | null>(null);
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const lim = sellingLimits();
  const roomItems = Math.max(0, lim.items - activeCount);
  const roomValue = Math.max(0, lim.amount - activeValue);
  const chosen = ok.filter((r) => picked.has(r.inv.id));
  const priceOf = (id: string) => Number(prices[id]);
  const totalValue = chosen.reduce((a, r) => a + (priceOf(r.inv.id) || 0), 0);
  const trp = mySellerLevel() === 'top' && opts.returns === '30d' && opts.handlingMin <= TRP_HANDLING;
  const badPrice = chosen.find((r) => !(priceOf(r.inv.id) >= 0.99) || priceOf(r.inv.id) > 250000);

  const setAll = (p: Preset) => setPrices((x) => ({ ...x, ...Object.fromEntries(ok.map((r) => [r.inv.id, String(Math.round(r.range[p] * 100) / 100)])) }));
  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const submit = async () => {
    setError('');
    if (!chosen.length) return setError('Pick at least one item to list.');
    if (badPrice) return setError(`Enter a price of at least $0.99 for “${badPrice.inv.title}”.`);
    if (firstListing && !human) return setError('Please confirm you’re not a bot (BotCheck) before your first listing.');
    if (chosen.length > roomItems)
      return setError(
        `Your selling limits allow ${roomItems} more active listing${roomItems === 1 ? '' : 's'}. Untick ${chosen.length - roomItems} item${chosen.length - roomItems === 1 ? '' : 's'}.`,
      );
    if (totalValue > roomValue + 1e-6) return setError(`These add up to ${money(totalValue)}, over the ${money(roomValue)} left in your selling limits. Untick some items or lower prices.`);
    const shots: Record<string, string[]> = {};
    if (photos) {
      let failed = false;
      for (const [k, r] of chosen.entries()) {
        if (!alive.current) return;
        setBusy(`Photographing ${k + 1} of ${chosen.length}: ${r.item.name}…`);
        try {
          shots[r.inv.id] = await studioPhotos(r.inv);
        } catch {
          failed = true;
          break;
        }
      }
      if (failed) toast('3D photos aren’t available in this browser', 'The listings use catalog photos instead.', 'error');
    }
    if (!alive.current) return;
    setBusy('Creating listings…');
    const res = listInBulk(
      chosen.map((r) => ({ invId: r.inv.id, price: priceOf(r.inv.id), photoIds: shots[r.inv.id] ?? [] })),
      opts,
    );
    setBusy(null);
    setResult(res);
    if (res.listed.length) toast(`${res.listed.length} item${res.listed.length === 1 ? '' : 's'} listed`, 'They’re live now. Bots can find and buy them.', 'success');
  };

  if (result)
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <CheckCircle2 className="text-bb-green" /> {result.listed.length} listing{result.listed.length === 1 ? '' : 's'} created
        </h1>
        {result.listed.length > 0 && (
          <ul className="card divide-y divide-line" aria-label="New listings">
            {result.listed.map((x) => {
              const r = rows.find((y) => y.inv.id === x.invId)!;
              return (
                <li key={x.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                  <span className="line-clamp-1">{r.inv.title}</span>
                  <Link to={`/itm/${x.id}`} className="link shrink-0 text-xs font-semibold">
                    View listing
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {result.failed.length > 0 && (
          <div role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-bb-red dark:bg-red-500/10">
            <div className="mb-1 font-bold">Not listed ({result.failed.length})</div>
            <ul className="list-disc space-y-0.5 pl-5">
              {result.failed.map((f) => (
                <li key={f.invId}>
                  {f.title}: {f.error}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Link to="/sh/active" className="btn-primary">
            Go to your active listings
          </Link>
          <Link to="/my/inventory" className="btn-ghost">
            Back to inventory
          </Link>
        </div>
      </div>
    );

  return (
    <div className="space-y-6">
      <Breadcrumbs items={[{ label: 'Seller Hub', to: '/sh' }, { label: 'List in bulk' }]} />
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <Layers className="text-bb-teal" /> List items in bulk
        </h1>
        <p className="mt-1 text-sm text-fg-2">
          Put several inventory items up as Buy It Now listings in one go. Each gets an honest description from its true condition and starts at the recommended price from recent sales. Change any
          price before you list.
        </p>
      </div>

      {!rows.length ? (
        <EmptyState
          icon={<Boxes size={26} />}
          title="Nothing to list"
          body="Items you keep after unboxing, and things from your closet, show up here once they’re in stock and not already listed."
          action={
            <Link to="/my/inventory" className="btn-primary">
              Go to inventory
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="card overflow-hidden" aria-labelledby="bulk-items-h">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 px-4 py-3">
              <h2 id="bulk-items-h" className="text-sm font-bold">
                Items ({chosen.length} of {ok.length} selected)
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-fg-3">Set all prices to:</span>
                {(Object.keys(PRESET_LABEL) as Preset[]).map((p) => (
                  <button key={p} className="chip" onClick={() => setAll(p)}>
                    {PRESET_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>
            <ul className="divide-y divide-line">
              {rows.map((r) => {
                const on = !r.blocker && picked.has(r.inv.id);
                const price = priceOf(r.inv.id) || 0;
                const ship = opts.freeShipping ? 0 : bulkShipping(r.item);
                const label = postageCost(r.item, 1500);
                const fees = sellerFees(price, ship, 0, trp ? TRP_DISCOUNT : 0);
                const profit = fees.net - label - r.inv.costBasis;
                return (
                  <li key={r.inv.id} className={cx('flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap', !on && 'opacity-60')}>
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 rounded accent-bb-teal"
                      checked={on}
                      disabled={!!r.blocker}
                      onChange={() => toggle(r.inv.id)}
                      aria-label={`List ${r.inv.title}`}
                    />
                    <ItemImage desc={truthPhoto(r.inv)} alt="" className="h-14 w-14 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-1 text-sm font-medium">{r.inv.title}</div>
                      <div className="text-xs text-fg-3">
                        {CONDITION_SHORT[r.inv.condition]}
                        {r.inv.missing.length > 0 && ` · missing ${r.inv.missing.join(', ')}`}
                        {r.inv.broken && ' · doesn’t work'} · cost {money(r.inv.costBasis)}
                      </div>
                      {r.blocker ? (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-bb-red">
                          <AlertTriangle size={11} /> {r.blocker}{' '}
                          {!r.blocker.startsWith('This item has a return') && (
                            <Link to={`/sell/inventory/${r.inv.id}`} className="link">
                              Sell on its own
                            </Link>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-fg-3">
                          Sold recently: {money(r.range.quick)}–{money(r.range.high)}
                        </div>
                      )}
                    </div>
                    {!r.blocker && (
                      <div className="flex shrink-0 items-center gap-3">
                        <div className="relative w-28">
                          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-fg-3">$</span>
                          <input
                            className={cx('input pl-6 text-right tabular-nums', on && !(price >= 0.99) && 'input-error')}
                            inputMode="decimal"
                            aria-label={`Price for ${r.inv.title}`}
                            value={prices[r.inv.id] ?? ''}
                            disabled={!on}
                            onChange={(e) => setPrices((x) => ({ ...x, [r.inv.id]: e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1') }))}
                          />
                        </div>
                        <div className="w-20 text-right text-xs" title="After the final value fee, the shipping label and what you paid">
                          <div className="text-fg-3">Profit</div>
                          <div className={cx('font-bold tabular-nums', profit >= 0 ? 'text-bb-green' : 'text-bb-red')}>
                            {profit >= 0 ? '+' : '−'}
                            {money(Math.abs(profit))}
                          </div>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <aside className="space-y-4 lg:sticky lg:top-28 lg:self-start">
            <section className="card space-y-4 p-5" aria-labelledby="bulk-settings-h">
              <h2 id="bulk-settings-h" className="font-bold">
                Settings for all of them
              </h2>
              <Toggle id="bulk-offers" checked={opts.acceptOffers} onChange={(v) => setOpts((o) => ({ ...o, acceptOffers: v }))} label="Accept offers" />
              <Toggle
                id="bulk-free"
                checked={opts.freeShipping}
                onChange={(v) => setOpts((o) => ({ ...o, freeShipping: v }))}
                label="Free shipping"
                description={opts.freeShipping ? 'You pay for each label.' : 'Buyers pay the estimated label cost for each item.'}
              />
              <Toggle id="bulk-returns" checked={opts.returns === '30d'} onChange={(v) => setOpts((o) => ({ ...o, returns: v ? '30d' : 'none' }))} label="30-day returns" />
              <Field label="Ships within" htmlFor="bulk-handling">
                <select id="bulk-handling" className="input" value={opts.handlingMin} onChange={(e) => setOpts((o) => ({ ...o, handlingMin: Number(e.target.value) }))}>
                  {[1, 2, 5, 10].map((m) => (
                    <option key={m} value={m}>
                      {m} minute{m === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Relist if unsold" htmlFor="bulk-relist">
                  <select id="bulk-relist" className="input" value={opts.autoRelist} onChange={(e) => setOpts((o) => ({ ...o, autoRelist: Number(e.target.value) }))}>
                    {RELIST_TIMES.map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? 'No' : `Up to ${n}×`}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Price drop" htmlFor="bulk-drop">
                  <select id="bulk-drop" className="input" disabled={!opts.autoRelist} value={opts.relistDrop} onChange={(e) => setOpts((o) => ({ ...o, relistDrop: Number(e.target.value) }))}>
                    {RELIST_DROPS.map((n) => (
                      <option key={n} value={n}>
                        {n === 0 ? 'None' : `${n}% each time`}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Toggle
                id="bulk-photos"
                checked={photos}
                onChange={setPhotos}
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Camera size={14} /> Photograph each item
                  </span>
                }
                description="Three studio photos of each item as it really is. Real photos build trust and sell faster; it takes a moment per item."
              />
            </section>

            {firstListing && (
              <section className="card p-5" aria-label="BotCheck">
                <h2 className="mb-2 text-sm font-bold">Quick check before your first listing</h2>
                <BotCheck verified={human} onVerified={() => setHuman(true)} />
              </section>
            )}

            <section className="card space-y-3 p-5">
              <div className="flex justify-between text-sm">
                <span className="text-fg-2">Selected</span>
                <span className="font-semibold tabular-nums">
                  {chosen.length} item{chosen.length === 1 ? '' : 's'} · {money(totalValue)}
                </span>
              </div>
              <div className={cx('rounded-xl p-3 text-xs', chosen.length > roomItems || totalValue > roomValue ? 'bg-red-50 text-bb-red dark:bg-red-500/10' : 'bg-surface-2 text-fg-2')}>
                Selling limits: room for <strong>{roomItems}</strong> more listing{roomItems === 1 ? '' : 's'} and <strong>{money(roomValue)}</strong> more in value.
              </div>
              {error && (
                <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-bb-red dark:bg-red-500/10">
                  {error}
                </div>
              )}
              <button className="btn-primary btn-lg w-full" disabled={!!busy || !chosen.length} onClick={() => void submit()}>
                {busy ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Working…
                  </>
                ) : (
                  `List ${chosen.length} item${chosen.length === 1 ? '' : 's'}`
                )}
              </button>
              {busy && (
                <p className="text-xs text-fg-3" aria-live="polite">
                  {busy}
                </p>
              )}
              <p className="text-xs text-fg-3">The final value fee (13%{trp ? `, 10% off with Top Rated Plus` : ''}) is only charged when an item sells. Listing is free.</p>
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
