import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, HandCoins, Gavel, ShoppingCart, Megaphone, Pencil, Send, XCircle, Search, RotateCw, Tag, Plus } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { endListing, togglePromote } from '../../../sell/sell';
import { auctionFor } from '../../../sim/market';
import { coverPhoto } from '../../../images/photos';
import { CONDITION_LABEL } from '../../../catalog';
import type { UserListing } from '../../../sim/types';
import { ItemImage } from '../../components/ItemImage';
import { Countdown, EmptyState, Modal } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { ReviseModal, PromoteModal, WatchersOfferModal } from './shared';
import { money, ago, cx, dateTime } from '../../format';

type Sort = 'ending' | 'newest' | 'price_desc' | 'price_asc' | 'watchers' | 'views';
const SORTS: [Sort, string][] = [
  ['ending', 'Ending soonest'],
  ['newest', 'Newly listed'],
  ['watchers', 'Most watchers'],
  ['views', 'Most views'],
  ['price_desc', 'Price: high to low'],
  ['price_asc', 'Price: low to high'],
];

export function ActiveListings() {
  const now = useNow(1000);
  const all = useGame((s) => s.listings);
  const offers = useGame((s) => s.botOffers);
  const vacation = useGame((s) => s.settings.vacation);
  const [q, setQ] = useState('');
  const [fmt, setFmt] = useState<'all' | 'bin' | 'auction'>('all');
  const [sort, setSort] = useState<Sort>('ending');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<{ kind: 'revise' | 'promote' | 'watchers' | 'end'; L: UserListing } | null>(null);
  const [bulkEnd, setBulkEnd] = useState(false);

  const active = all.filter((l) => l.status === 'active');
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const xs = active.filter((L) => (fmt === 'all' || L.format === fmt) && (!ql || L.title.toLowerCase().includes(ql)));
    const price = (L: UserListing) => (L.format === 'bin' ? L.price : auctionFor(L, now).price);
    xs.sort((a, b) => {
      switch (sort) {
        case 'ending':
          return a.end - b.end;
        case 'newest':
          return b.createdAt - a.createdAt;
        case 'watchers':
          return b.watchers - a.watchers;
        case 'views':
          return b.views - a.views;
        case 'price_desc':
          return price(b) - price(a);
        case 'price_asc':
          return price(a) - price(b);
      }
    });
    return xs;
  }, [active, q, fmt, sort, Math.floor(now / 5000)]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id: string) => {
    const n = new Set(sel);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    setSel(n);
  };
  const selected = rows.filter((L) => sel.has(L.id));
  const allOn = rows.length > 0 && rows.every((L) => sel.has(L.id));

  return (
    <div>
      <HubHeader
        title="Active listings"
        sub={`${active.length} listing${active.length === 1 ? '' : 's'} live`}
        action={
          <Link to="/sell" className="btn-primary btn-sm">
            <Plus size={14} /> Create listing
          </Link>
        }
      />
      {vacation && (
        <div className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
          Vacation mode is on: your listings are hidden from bots. Turn it off in Settings to start selling again.
        </div>
      )}
      {active.length === 0 ? (
        <EmptyState
          icon={<Tag size={26} />}
          title="No active listings"
          body="List something from your inventory and bots will start watching, asking and bidding."
          action={
            <Link to="/sell" className="btn-primary">
              Create listing
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
              <input className="input pl-9" placeholder="Search your listings" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search your listings" />
            </div>
            <div className="inline-flex rounded-lg bg-surface-2 p-0.5" role="group" aria-label="Format">
              {(['all', 'bin', 'auction'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFmt(f)}
                  aria-pressed={fmt === f}
                  className={cx('rounded-md px-3 py-1.5 text-xs font-semibold', fmt === f ? 'bg-surface text-fg shadow' : 'text-fg-3')}
                >
                  {f === 'all' ? 'All' : f === 'bin' ? 'Buy It Now' : 'Auctions'}
                </button>
              ))}
            </div>
            <select className="input w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
              {SORTS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="mb-2 flex min-h-9 flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2 px-1">
              <input type="checkbox" className="h-4 w-4 accent-bb-teal" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(rows.map((L) => L.id)))} aria-label="Select all" />
              {selected.length ? `${selected.length} selected` : 'Select all'}
            </label>
            {selected.length > 0 && (
              <>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    selected.forEach((L) => togglePromote(L.id, Math.max(5, L.promoRate)));
                    toast(`Promoted ${selected.length} listing${selected.length === 1 ? '' : 's'}`, 'Ad rate 5% (or your current rate if higher).', 'success');
                    setSel(new Set());
                  }}
                >
                  <Megaphone size={14} /> Promote at 5%
                </button>
                <button
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    selected.forEach((L) => L.promoted && togglePromote(L.id, 0));
                    setSel(new Set());
                  }}
                >
                  Stop promoting
                </button>
                <button className="btn-ghost btn-sm text-bb-red" onClick={() => setBulkEnd(true)}>
                  <XCircle size={14} /> End listings
                </button>
              </>
            )}
          </div>
          {rows.length === 0 ? (
            <p className="card p-6 text-center text-sm text-fg-3">No listings match.</p>
          ) : (
            <ul className="space-y-3">
              {rows.map((L) => {
                const a = L.format === 'auction' ? auctionFor(L, now) : null;
                const pending = offers.filter((o) => o.listingId === L.id && o.status === 'pending').length;
                const wo = L.watcherOffer && !L.watcherOffer.decided && L.watcherOffer.expiresAt > now ? L.watcherOffer : null;
                return (
                  <li key={L.id} className={cx('card flex flex-col gap-3 p-3 sm:flex-row sm:items-center', sel.has(L.id) && 'ring-2 ring-bb-teal')}>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <input type="checkbox" className="h-4 w-4 shrink-0 accent-bb-teal" checked={sel.has(L.id)} onChange={() => toggle(L.id)} aria-label={`Select ${L.title}`} />
                      <Link to={`/itm/${L.id}`} className="shrink-0">
                        <ItemImage desc={coverPhoto(L)} alt="" className="h-20 w-20 rounded-lg" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link to={`/itm/${L.id}`} className="line-clamp-2 text-sm font-semibold hover:underline">
                          {L.title}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-fg-3">
                          <span className="inline-flex items-center gap-1">
                            {L.format === 'auction' ? <Gavel size={12} /> : <ShoppingCart size={12} />}
                            {L.format === 'auction' ? 'Auction' : 'Buy It Now'}
                          </span>
                          <span>· {CONDITION_LABEL[L.condition]}</span>
                          {L.promoted && <span className="badge bg-bb-violet/15 text-bb-violet">Promoted {L.promoRate}%</span>}
                          {wo && <span className="badge bg-bb-teal/15 text-bb-teal">Watcher offer {money(wo.price)}</span>}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-fg-2">
                          <span className="inline-flex items-center gap-1">
                            <Eye size={12} /> {L.views}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Heart size={12} /> {L.watchers}
                          </span>
                          {L.acceptsOffers && (
                            <Link to="/sh/offers" className={cx('inline-flex items-center gap-1', pending > 0 && 'font-bold text-bb-orange')}>
                              <HandCoins size={12} /> {pending} offer{pending === 1 ? '' : 's'}
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:w-64 sm:justify-end">
                      <div className="text-right">
                        <div className="font-bold tabular-nums">{money(a ? a.price : L.price)}</div>
                        <div className="text-xs text-fg-3">
                          {a ? (
                            <>
                              {a.bidCount} bid{a.bidCount === 1 ? '' : 's'}
                              {L.reserve > 0 && <span className={a.reserveMet ? 'text-bb-green' : 'text-bb-orange'}> · reserve {a.reserveMet ? 'met' : 'not met'}</span>}
                            </>
                          ) : L.shipping === 0 ? (
                            'Free shipping'
                          ) : (
                            `+${money(L.shipping)} shipping`
                          )}
                        </div>
                        <Countdown end={L.end} compact className="text-xs" />
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {L.format === 'bin' && (
                          <IconBtn label="Revise price" onClick={() => setModal({ kind: 'revise', L })}>
                            <Pencil size={15} />
                          </IconBtn>
                        )}
                        <IconBtn label={L.promoted ? 'Edit promotion' : 'Promote'} onClick={() => setModal({ kind: 'promote', L })} active={L.promoted}>
                          <Megaphone size={15} />
                        </IconBtn>
                        {L.format === 'bin' && (
                          <IconBtn label="Send offer to watchers" onClick={() => setModal({ kind: 'watchers', L })} disabled={!L.watcherIds.length || !!wo}>
                            <Send size={15} />
                          </IconBtn>
                        )}
                        <IconBtn label="End listing" onClick={() => setModal({ kind: 'end', L })} danger disabled={!!a && a.bidCount > 0}>
                          <XCircle size={15} />
                        </IconBtn>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {modal?.kind === 'revise' && <ReviseModal L={modal.L} open onClose={() => setModal(null)} />}
      {modal?.kind === 'promote' && <PromoteModal L={modal.L} open onClose={() => setModal(null)} />}
      {modal?.kind === 'watchers' && <WatchersOfferModal L={modal.L} open onClose={() => setModal(null)} />}
      <Modal
        open={modal?.kind === 'end' || bulkEnd}
        onClose={() => (setModal(null), setBulkEnd(false))}
        title={bulkEnd ? `End ${selected.length} listing${selected.length === 1 ? '' : 's'}?` : 'End this listing?'}
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => (setModal(null), setBulkEnd(false))}>
              Keep listed
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                const targets = bulkEnd ? selected : modal ? [modal.L] : [];
                const errs = targets.map((L) => endListing(L.id)).filter((r) => !r.ok);
                if (errs.length) toast(`${errs.length} couldn’t be ended`, errs[0].error, 'warn');
                setModal(null);
                setBulkEnd(false);
                setSel(new Set());
              }}
            >
              End listing{bulkEnd && selected.length !== 1 ? 's' : ''}
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-2">Pending offers expire and the item goes back to your inventory. You can relist it later from Unsold &amp; ended. Auctions with bids can’t be ended early.</p>
      </Modal>
    </div>
  );
}

function IconBtn({ label, onClick, children, disabled, danger, active }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; danger?: boolean; active?: boolean }) {
  return (
    <button
      className={cx(
        'grid h-9 w-9 place-items-center rounded-lg border border-line transition disabled:cursor-not-allowed disabled:opacity-40',
        danger ? 'hover:border-bb-red hover:text-bb-red' : 'hover:border-bb-teal hover:text-bb-teal',
        active && 'border-bb-violet text-bb-violet',
      )}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

export function UnsoldListings() {
  const now = useNow(10000);
  const all = useGame((s) => s.listings);
  const inventory = useGame((s) => s.inventory);
  const rows = all.filter((l) => l.status === 'unsold' || l.status === 'ended').sort((a, b) => b.end - a.end);
  return (
    <div>
      <HubHeader title="Unsold & ended" sub="Relist with one click: we keep your photos, title and description." />
      {rows.length === 0 ? (
        <EmptyState icon={<RotateCw size={26} />} title="Nothing here" body="Listings that end without selling show up here so you can relist them." />
      ) : (
        <ul className="space-y-3">
          {rows.map((L) => {
            const inv = L.invId ? inventory.find((i) => i.id === L.invId) : undefined;
            const relisted = !!inv?.listingId && inv.listingId !== L.id;
            const gone = !!inv?.soldAt || (L.invId && !inv);
            const why = L.status === 'ended' ? 'You ended it' : L.format === 'auction' ? (L.bids.length ? 'Reserve not met' : 'No bids') : 'Didn’t sell in time';
            return (
              <li key={L.id} className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <ItemImage desc={coverPhoto(L)} alt="" className="h-16 w-16 shrink-0 rounded-lg" />
                  <div className="min-w-0">
                    <Link to={`/itm/${L.id}`} className="line-clamp-2 text-sm font-semibold hover:underline">
                      {L.title}
                    </Link>
                    <div className="text-xs text-fg-3" title={dateTime(L.end)}>
                      {why} · ended {ago(L.end, now)} · {L.format === 'auction' ? `start ${money(L.price)}` : money(L.price)} · {L.views} views
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {relisted ? (
                    <Link to={`/itm/${inv!.listingId}`} className="btn-ghost btn-sm">
                      Relisted · view
                    </Link>
                  ) : gone ? (
                    <span className="text-xs text-fg-3">Item no longer in inventory</span>
                  ) : (
                    <Link to={`/sell/relist/${L.id}`} className="btn-primary btn-sm">
                      <RotateCw size={14} /> Relist
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
