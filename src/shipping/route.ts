import { CITIES, distanceKm } from '../bots/locations';
import type { Place, Purchase, ShipStatus } from '../store/types';

/** BotBay's (fictional) authentication facility. */
export const AUTH_CENTER: Place = { lat: 38.25, lon: -85.76, label: 'BotBay Authentication Center, Louisville, KY' };

export interface RouteStop {
  place: Place;
  kind: 'origin' | 'hub' | 'auth' | 'dest';
  label: string;
}

export interface TrackEvent {
  t: number;
  status: ShipStatus;
  title: string;
  detail: string;
}

export interface RoutePlan {
  stops: RouteStop[];
  /** times at which the package reaches each stop (same length as stops) */
  times: number[];
  /** extra dwell at a stop (auth center): [arrive, leave] */
  dwell: Map<number, number>;
  events: TrackEvent[];
  km: number;
}

function shortLabel(p: Place): string {
  return p.label.split(',').slice(0, 2).join(',');
}

function hubFor(a: Place, b: Place): Place | null {
  if (distanceKm(a, b) < 700) return null;
  const mid = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 };
  let best: (typeof CITIES)[number] | null = null;
  let bestScore = Infinity;
  for (const c of CITIES) {
    if (c.w < 2) continue;
    const da = distanceKm(c, a);
    const db = distanceKm(c, b);
    if (da < 250 || db < 250) continue;
    const score = distanceKm(c, mid) - c.w * 40;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (!best || distanceKm(best, mid) > distanceKm(a, b) * 0.45) return null;
  return { lat: best.lat, lon: best.lon, label: `${best.name}, ${best.cc === 'US' ? best.region : best.country}` };
}

export function planRoute(p: Pick<Purchase, 'from' | 'to' | 'timeline' | 'auth' | 'carrier' | 'status'>): RoutePlan {
  const tl = p.timeline;
  const stops: RouteStop[] = [{ place: p.from, kind: 'origin', label: shortLabel(p.from) }];
  const times: number[] = [tl.inTransit];
  const dwell = new Map<number, number>();
  const hub = p.auth ? null : hubFor(p.from, p.to);
  if (hub) {
    stops.push({ place: hub, kind: 'hub', label: `BotPost hub · ${shortLabel(hub)}` });
    times.push(tl.inTransit + (tl.outForDelivery - tl.inTransit) * 0.5);
  }
  if (p.auth && tl.auth) {
    stops.push({ place: AUTH_CENTER, kind: 'auth', label: 'Authentication Center' });
    times.push(tl.auth);
    dwell.set(stops.length - 1, tl.auth + (tl.outForDelivery - tl.auth) * 0.4);
  }
  stops.push({ place: p.to, kind: 'dest', label: shortLabel(p.to) });
  times.push(tl.delivered);

  const events: TrackEvent[] = [
    { t: tl.placed, status: 'processing', title: 'Order placed', detail: 'Payment confirmed. The seller has been notified.' },
    { t: tl.shipped, status: 'shipped', title: 'Shipped', detail: `${p.carrier} picked up the package in ${shortLabel(p.from)}.` },
    { t: tl.inTransit, status: 'in_transit', title: 'In transit', detail: `Departed the ${shortLabel(p.from)} facility.` },
  ];
  if (hub) events.push({ t: times[1], status: 'in_transit', title: 'Arrived at hub', detail: `Sorted at the BotPost hub in ${shortLabel(hub)}.` });
  if (p.auth && tl.auth) {
    events.push({ t: tl.auth, status: 'auth_center', title: 'At authentication center', detail: 'Our authenticators are inspecting the item.' });
    if (p.status !== 'auth_failed') events.push({ t: dwell.get(stops.length - 2)!, status: 'auth_center', title: 'Passed authentication', detail: 'Verified genuine and on its way to you.' });
  }
  events.push({ t: tl.outForDelivery, status: 'out_for_delivery', title: 'Out for delivery', detail: `On the truck in ${shortLabel(p.to)}.` });
  events.push({ t: tl.delivered, status: 'delivered', title: 'Delivered', detail: `Left at the front door in ${shortLabel(p.to)}.` });
  events.sort((a, b) => a.t - b.t);

  let km = 0;
  for (let i = 1; i < stops.length; i++) km += distanceKm(stops[i - 1].place, stops[i].place);
  return { stops, times, dwell, events, km };
}

/** Where the package is: segment index and 0..1 progress along it. */
export function packagePosition(plan: RoutePlan, now: number): { seg: number; f: number; atStop: number | null } {
  const { times, dwell } = plan;
  if (now <= times[0]) return { seg: 0, f: 0, atStop: 0 };
  for (let i = 1; i < times.length; i++) {
    const leave = dwell.get(i - 1) ?? times[i - 1];
    if (now < leave) return { seg: i - 1, f: 0, atStop: i - 1 };
    if (now < times[i]) return { seg: i - 1, f: (now - leave) / Math.max(1, times[i] - leave), atStop: null };
  }
  return { seg: times.length - 2, f: 1, atStop: times.length - 1 };
}
