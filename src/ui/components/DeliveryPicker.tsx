import { MapPin, Truck, Zap, Rocket } from 'lucide-react';
import type { SellerDelivery } from '../../checkout/pricing';
import { DELIVERY_LABEL, type Delivery } from '../../shipping/delivery';
import { money, cx } from '../format';

const ICON: Record<Delivery, typeof Truck> = { standard: Truck, expedited: Zap, oneday: Rocket, pickup: MapPin };

function eta(min: number, kind: Delivery): string {
  const m = Math.max(1, Math.round(min));
  return kind === 'pickup' ? `Ready in about ${m} min` : `Arrives in about ${m} min`;
}

/** Delivery choices for one seller's items at checkout: as listed, faster shipping, or local pickup. */
export function DeliveryPicker({ d, onChange }: { d: SellerDelivery; onChange: (k: Delivery) => void }) {
  const name = `delivery-${d.sellerId}`;
  return (
    <fieldset className="mt-3 rounded-xl border border-line p-3" data-testid={`delivery-${d.sellerId}`}>
      <legend className="px-1 text-xs font-semibold text-fg-2">
        Delivery from {d.handle} ({d.listingIds.length} item{d.listingIds.length > 1 ? 's' : ''})
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {d.options.map((o) => {
          const Icon = ICON[o.kind];
          const label = o.kind === 'standard' && d.asListed === 'expedited' ? 'Expedited (as listed)' : DELIVERY_LABEL[o.kind];
          const on = d.chosen === o.kind;
          return (
            <label
              key={o.kind}
              className={cx('flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm transition-colors', on ? 'border-bb-teal bg-bb-teal/5' : 'border-line hover:border-fg-3')}
            >
              <input type="radio" name={name} className="mt-1" checked={on} onChange={() => onChange(o.kind)} aria-label={`${label} from ${d.handle}`} />
              <Icon size={16} className={cx('mt-0.5 shrink-0', on ? 'text-bb-teal' : 'text-fg-3')} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2 font-semibold">
                  <span>{label}</span>
                  <span className={cx('tabular-nums', o.kind === 'pickup' && 'text-bb-green')}>
                    {o.kind === 'pickup' ? (d.pickupSaves > 0 ? `Free (save ${money(d.pickupSaves)})` : 'Free') : o.fee > 0 ? `+${money(o.fee)}` : 'Included'}
                  </span>
                </span>
                <span className="block text-xs text-fg-3">
                  {eta(o.etaMin, o.kind)}
                  {o.kind === 'pickup' && d.pickup ? ` · ${d.pickup.place}, ${d.pickup.km} km away · collect within 2 h` : ''}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {d.unavailable.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[11px] text-fg-3">
          {d.unavailable.map((u) => (
            <li key={u.kind}>
              {DELIVERY_LABEL[u.kind]}: {u.why}
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
