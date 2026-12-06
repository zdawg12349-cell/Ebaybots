import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone, Send, Percent, Plane } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { togglePromote, revisePrice } from '../../../sell/sell';
import { coverPhoto } from '../../../images/photos';
import type { UserListing } from '../../../sim/types';
import { ItemImage } from '../../components/ItemImage';
import { EmptyState, Modal, Toggle } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { PromoteModal, WatchersOfferModal } from './shared';
import { money, cx } from '../../format';

export default function Marketing() {
  const now = useNow(5000);
  const listings = useGame((s) => s.listings);
  const sales = useGame((s) => s.sales);
  const vacation = useGame((s) => s.settings.vacation);
  const [promo, setPromo] = useState<UserListing | null>(null);
  const [watch, setWatch] = useState<UserListing | null>(null);
  const [markdown, setMarkdown] = useState(false);
  const [mdPct, setMdPct] = useState(10);
  const [allRate, setAllRate] = useState(5);
  const active = listings.filter((l) => l.status === 'active');
  const bin = active.filter((l) => l.format === 'bin');
  const promoted = active.filter((l) => l.promoted);
  const promoSales = sales.filter((s) => s.promoted && s.status !== 'cancelled');
  const adSpend = promoSales.reduce((a, s) => a + s.promoFee, 0);
  const adRevenue = promoSales.reduce((a, s) => a + s.price, 0);
  const watched = bin.filter((l) => l.watcherIds.length > 0);

  return (
    <div className="space-y-6">
      <HubHeader title="Marketing" sub="Promote listings, send offers to watchers, and run sales to move inventory faster." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Promoted now" value={`${promoted.length} / ${active.length}`} />
        <Tile label="Sales from ads" value={String(promoSales.length)} />
        <Tile label="Ad revenue" value={money(adRevenue)} />
        <Tile label="Ad fees paid" value={money(adSpend)} sub={adRevenue ? `${((adSpend / adRevenue) * 100).toFixed(1)}% of ad revenue` : undefined} />
      </div>

      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 font-bold">
            <Megaphone size={17} className="text-bb-violet" /> Promoted listings
          </h2>
          {active.length > 0 && (
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor="all-rate" className="text-fg-2">
                Promote all at
              </label>
              <select id="all-rate" className="input w-auto py-1.5" value={allRate} onChange={(e) => setAllRate(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 8, 10, 12, 15].map((r) => (
                  <option key={r} value={r}>
                    {r}%
                  </option>
                ))}
              </select>
              <button
                className="btn-primary btn-sm"
                onClick={() => {
                  active.forEach((l) => togglePromote(l.id, allRate));
                  toast(`Promoting ${active.length} listing${active.length === 1 ? '' : 's'} at ${allRate}%`, undefined, 'success');
                }}
              >
                Apply
              </button>
            </div>
          )}
        </div>
        <p className="mb-4 text-sm text-fg-2">
          Promoted listings get a “Sponsored” spot in search and on similar items, so more bots see them. A higher ad rate means more visibility. You pay the rate only if the item sells.
        </p>
        {active.length === 0 ? (
          <EmptyState
            title="No active listings"
            body="Promote listings once you have some live."
            action={
              <Link to="/sell" className="btn-primary">
                Create listing
              </Link>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {active.map((L) => (
              <li key={L.id} className="flex items-center gap-3 py-2.5">
                <ItemImage desc={coverPhoto(L)} alt="" className="h-11 w-11 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <Link to={`/itm/${L.id}`} className="line-clamp-1 text-sm font-medium hover:underline">
                    {L.title}
                  </Link>
                  <div className="text-xs text-fg-3">
                    {L.views} views · {L.watchers} watchers
                  </div>
                </div>
                <span className={cx('badge', L.promoted ? 'bg-bb-violet/15 text-bb-violet' : 'bg-surface-3 text-fg-3')}>{L.promoted ? `${L.promoRate}%` : 'Off'}</span>
                <button className="btn-secondary btn-sm" onClick={() => setPromo(L)}>
                  {L.promoted ? 'Edit' : 'Promote'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            <Send size={17} className="text-bb-teal" /> Offers to watchers
          </h2>
          <p className="mb-3 text-sm text-fg-2">Bots watching your item are interested but waiting for a better price. Send a one-time discount.</p>
          {watched.length === 0 ? (
            <p className="text-sm text-fg-3">No Buy It Now listings have watchers yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {watched.map((L) => {
                const out = L.watcherOffer && !L.watcherOffer.decided && L.watcherOffer.expiresAt > now;
                return (
                  <li key={L.id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm">{L.title}</span>
                    <span className="text-xs text-fg-3">{L.watcherIds.length} watching</span>
                    <button className="btn-secondary btn-sm" onClick={() => setWatch(L)} disabled={!!out}>
                      {out ? 'Offer sent' : 'Send offer'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="card p-5">
          <h2 className="mb-2 flex items-center gap-2 font-bold">
            <Percent size={17} className="text-bb-orange" /> Run a sale
          </h2>
          <p className="mb-3 text-sm text-fg-2">Mark down every active Buy It Now listing at once. Watchers get a price-drop alert, and bots love a deal.</p>
          <div className="flex flex-wrap items-center gap-2">
            {[5, 10, 15, 20, 25].map((p) => (
              <button key={p} className={cx('chip', mdPct === p && 'chip-on')} onClick={() => setMdPct(p)} aria-pressed={mdPct === p}>
                {p}% off
              </button>
            ))}
          </div>
          <button className="btn-primary btn-sm mt-3" disabled={!bin.length} onClick={() => setMarkdown(true)}>
            Mark down {bin.length} listing{bin.length === 1 ? '' : 's'}
          </button>
        </section>
      </div>

      <section className="card p-5">
        <Toggle
          id="mk-vacation"
          checked={vacation}
          onChange={(v) => {
            useGame.setState((s) => {
              s.settings.vacation = v;
            });
            toast(v ? 'Vacation mode on' : 'Vacation mode off', v ? 'Your listings are hidden from bots until you return.' : 'Your listings are visible again.', 'info');
          }}
          label={
            <span className="inline-flex items-center gap-1.5">
              <Plane size={15} /> Vacation mode
            </span>
          }
          description="Going away? Hide your listings so no one buys something you can’t ship. Timers keep running."
        />
      </section>

      {promo && <PromoteModal L={promo} open onClose={() => setPromo(null)} />}
      {watch && <WatchersOfferModal L={watch} open onClose={() => setWatch(null)} />}
      <Modal
        open={markdown}
        onClose={() => setMarkdown(false)}
        title={`Mark down by ${mdPct}%?`}
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setMarkdown(false)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                let n = 0;
                for (const L of bin) {
                  const np = Math.max(0.99, Math.round(L.price * (1 - mdPct / 100) * 100) / 100);
                  if (revisePrice(L.id, np).ok) n++;
                }
                toast(`Sale started: ${mdPct}% off`, `${n} listing${n === 1 ? '' : 's'} marked down.`, 'success');
                setMarkdown(false);
              }}
            >
              Start sale
            </button>
          </>
        }
      >
        <ul className="max-h-64 divide-y divide-line overflow-auto text-sm">
          {bin.map((L) => (
            <li key={L.id} className="flex justify-between gap-3 py-1.5">
              <span className="min-w-0 truncate">{L.title}</span>
              <span className="shrink-0 tabular-nums">
                <s className="text-fg-3">{money(L.price)}</s> {money(Math.max(0.99, Math.round(L.price * (1 - mdPct / 100) * 100) / 100))}
              </span>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-fg-3">{label}</div>
      <div className="mt-1 text-xl font-black tabular-nums">{value}</div>
      {sub && <div className="text-xs text-fg-3">{sub}</div>}
    </div>
  );
}
