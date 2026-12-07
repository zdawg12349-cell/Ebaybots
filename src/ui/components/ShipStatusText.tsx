import type { Purchase } from '../../store/types';
import { liveStatus, STATUS_LABEL } from '../../shipping/shipping';
import { Countdown } from './ui';

/** One line on where an order that isn't delivered yet is: shipping, local pickup, late or lost. */
export function ShipStatusText({ p, now }: { p: Purchase; now: number }) {
  const s = liveStatus(p, now);
  if (s === 'lost') return <>Lost in transit · refunded</>;
  if (s === 'cancelled') return <>Cancelled · refunded</>;
  if (p.pickup) {
    if (s === 'ready_for_pickup')
      return (
        <>
          Ready for pickup · collect within <Countdown end={p.pickup.by} compact />
        </>
      );
    return (
      <>
        Local pickup · ready in <Countdown end={p.pickup.readyAt} compact />
      </>
    );
  }
  if (now > p.timeline.delivered) return <>{STATUS_LABEL[s]} · running late</>;
  return (
    <>
      {STATUS_LABEL[s]} · arrives in <Countdown end={p.timeline.delivered} compact />
    </>
  );
}
