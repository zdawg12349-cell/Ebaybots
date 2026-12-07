import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PackageCheck, Truck, MessageSquare, Star, Search, Printer, Clock } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { shipSale, labelCostFor, leaveBuyerFeedback } from '../../../sell/sell';
import { getBot } from '../../../bots/botGen';
import { coverPhoto } from '../../../images/photos';
import type { Sale } from '../../../store/types';
import { ItemImage } from '../../components/ItemImage';
import { BotAvatar } from '../../components/Avatar';
import { ContactModal } from '../../components/ContactModal';
import { EmptyState, Modal, Toggle } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { SaleStatusBadge } from './shared';
import { money, ago, cx, timeLeft } from '../../format';

type Filter = 'ship' | 'transit' | 'done' | 'issues' | 'all';
const FILTERS: [Filter, string, (s: Sale) => boolean][] = [
  ['ship', 'Awaiting shipment', (s) => s.status === 'awaiting_shipment'],
  ['transit', 'Shipped', (s) => s.status === 'shipped'],
  ['done', 'Delivered & completed', (s) => s.status === 'delivered' || s.status === 'completed'],
  ['issues', 'Returns & cancellations', (s) => s.status === 'claim' || s.status === 'returned' || s.status === 'cancelled'],
  ['all', 'All', () => true],
];

export default function Orders() {
  const now = useNow(1000);
  const sales = useGame((s) => s.sales);
  const listings = useGame((s) => s.listings);
  const autoShip = useGame((s) => s.settings.autoShip);
  const autoInsure = useGame((s) => !!s.settings.autoInsure);
  const awaiting = sales.filter((s) => s.status === 'awaiting_shipment');
  const [filter, setFilter] = useState<Filter>(awaiting.length ? 'ship' : 'all');
  const [q, setQ] = useState('');
  const [ship, setShip] = useState<Sale[] | null>(null);
  const [contact, setContact] = useState<Sale | null>(null);
  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x[0] === filter)![2];
    const ql = q.trim().toLowerCase();
    return sales.filter((s) => f(s) && (!ql || s.title.toLowerCase().includes(ql) || (getBot(s.buyerId)?.handle ?? '').toLowerCase().includes(ql)));
  }, [sales, filter, q]);
  const labelTotal = ship ? ship.reduce((a, s) => a + labelCostFor(s.id), 0) : 0;

  return (
    <div>
      <HubHeader
        title="Orders"
        sub={awaiting.length ? `${awaiting.length} order${awaiting.length === 1 ? '' : 's'} to ship` : 'All caught up'}
        action={
          awaiting.length > 1 ? (
            <button className="btn-primary btn-sm" onClick={() => setShip(awaiting)}>
              <Printer size={14} /> Ship all ({awaiting.length})
            </button>
          ) : undefined
        }
      />
      <div className="card mb-4 p-4">
        <Toggle
          id="autoship"
          checked={autoShip}
          onChange={(v) => {
            useGame.setState((s) => {
              s.settings.autoShip = v;
            });
            if (v) awaiting.forEach((s) => shipSale(s.id));
          }}
          label="Ship automatically"
          description="Buy the label and ship the moment a bot pays. Never miss a ship-by time (label cost still applies)."
        />
        <div className="mt-3 border-t border-line pt-3">
          <Toggle
            id="autoinsure"
            checked={autoInsure}
            onChange={(v) =>
              useGame.setState((s) => {
                s.settings.autoInsure = v;
              })
            }
            label="Add shipping insurance to every label"
            description="If a parcel is lost or arrives damaged, the insurer refunds the buyer and you keep the sale. Costs about 1–3% of the order per label."
          />
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="scrollbar-none flex gap-1 overflow-x-auto">
          {FILTERS.map(([id, label, f]) => {
            const n = sales.filter(f).length;
            return (
              <button key={id} onClick={() => setFilter(id)} className={cx('chip shrink-0', filter === id && 'chip-on')} aria-pressed={filter === id}>
                {label}
                {id !== 'all' && n > 0 && <span className="ml-1 tabular-nums opacity-70">{n}</span>}
              </button>
            );
          })}
        </div>
        <div className="relative ml-auto w-full sm:w-60">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
          <input className="input pl-9" placeholder="Item or buyer" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={<PackageCheck size={26} />}
          title={sales.length ? 'No orders here' : 'No orders yet'}
          body={sales.length ? 'Try another filter.' : 'When a bot buys one of your listings, it shows up here to ship.'}
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => {
            const bot = getBot(s.buyerId);
            const L = listings.find((l) => l.id === s.listingId);
            const left = s.shipBy - now;
            return (
              <li key={s.id} className="card p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Link to={`/sale/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <ItemImage desc={L ? coverPhoto(L) : { kind: 'stock', itemId: s.itemId }} alt="" className="h-16 w-16 shrink-0 rounded-lg" localOnly />
                    <div className="min-w-0">
                      <div className="line-clamp-1 text-sm font-semibold hover:underline">{s.title}</div>
                      <div className="mt-0.5 flex items-start gap-1.5 text-xs text-fg-3">
                        <BotAvatar bot={bot} size={16} className="shrink-0" />
                        <span className="min-w-0">
                          {bot?.handle ?? 'buyer'} · {s.to.label} · sold {ago(s.soldAt, now)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <SaleStatusBadge status={s.status} />
                        {s.late && <span className="badge bg-bb-red/10 text-bb-red">Shipped late</span>}
                        {s.status === 'shipped' && s.deliverAt && <span className="text-xs text-fg-3">Arrives in {timeLeft(Math.max(0, s.deliverAt - now))}</span>}
                      </div>
                    </div>
                  </Link>
                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="text-right">
                      <div className="font-bold tabular-nums">{money(s.price + s.shipping)}</div>
                      <div className="text-xs text-fg-3">you get {money(s.net - s.label)}</div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      {s.status === 'awaiting_shipment' && (
                        <button className="btn-primary btn-sm" onClick={() => setShip([s])}>
                          <Truck size={14} /> Ship
                        </button>
                      )}
                      {(s.status === 'completed' || s.status === 'delivered') && !s.feedbackLeft && (
                        <button className="btn-secondary btn-sm" onClick={() => leaveBuyerFeedback(s.id)}>
                          <Star size={14} /> Feedback
                        </button>
                      )}
                      <button
                        className="grid h-8 w-8 place-items-center rounded-lg border border-line hover:border-bb-teal hover:text-bb-teal"
                        onClick={() => setContact(s)}
                        aria-label={`Message ${bot?.handle ?? 'buyer'}`}
                        title="Message buyer"
                      >
                        <MessageSquare size={15} />
                      </button>
                    </div>
                  </div>
                </div>
                {s.status === 'awaiting_shipment' && (
                  <div
                    className={cx(
                      'mt-3 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium',
                      left < 0 ? 'bg-bb-red/10 text-bb-red' : left < 2 * 60000 ? 'bg-bb-orange/10 text-bb-orange' : 'bg-surface-2 text-fg-2',
                    )}
                  >
                    <Clock size={13} /> {left < 0 ? `Ship-by time passed ${timeLeft(-left)} ago. Ship now or the buyer may cancel.` : `Ship within ${timeLeft(left)} to stay on time.`}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Modal
        open={!!ship}
        onClose={() => setShip(null)}
        title={ship && ship.length > 1 ? `Ship ${ship.length} orders` : 'Print label & ship'}
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setShip(null)}>
              Cancel
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                const res = (ship ?? []).map((s) => shipSale(s.id));
                const bad = res.filter((r) => !r.ok);
                if (bad.length) toast('Some orders couldn’t ship', bad[0].error, 'warn');
                setShip(null);
              }}
            >
              <Printer size={15} /> Buy label{ship && ship.length > 1 ? 's' : ''} · {money(labelTotal)}
            </button>
          </>
        }
      >
        {ship && (
          <div className="space-y-3 text-sm">
            <ul className="divide-y divide-line">
              {ship.map((s) => (
                <li key={s.id} className="flex justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate">
                    {s.title}
                    <span className="block text-xs text-fg-3">to {s.to.label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{money(labelCostFor(s.id))}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-fg-3">The label is paid from your balance. BotPost picks it up right away and the buyer gets tracking.</p>
          </div>
        )}
      </Modal>
      {contact && <ContactModal botId={contact.buyerId} listingId={contact.listingId} open onClose={() => setContact(null)} subject={`Order: ${contact.title}`} />}
    </div>
  );
}
