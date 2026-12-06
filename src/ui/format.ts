import { MIN, HOUR, DAY } from '../pricing/market';

export function money(n: number, opts: { cents?: boolean } = {}): string {
  const cents = opts.cents ?? true;
  if (Math.abs(n) < 0.005 || Object.is(n, -0)) n = 0;
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}

export function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function plural(n: number, word: string, pl = word + 's'): string {
  return `${n.toLocaleString()} ${n === 1 ? word : pl}`;
}

/** "2d 4h", "13m 05s", "45s": auction-style time left. */
export function timeLeft(ms: number): string {
  if (ms <= 0) return 'Ended';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

export function clockTime(ms: number): string {
  if (ms <= 0) return '0:00';
  const s = Math.ceil(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function ago(t: number, now: number): string {
  const d = now - t;
  if (d < 45_000) return 'just now';
  if (d < HOUR) return `${Math.round(d / MIN)}m ago`;
  if (d < DAY) return `${Math.round(d / HOUR)}h ago`;
  if (d < 30 * DAY) return `${Math.round(d / DAY)}d ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function dateShort(t: number): string {
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function dateLong(t: number): string {
  return new Date(t).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

export function dateTime(t: number): string {
  return new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function timeOfDay(t: number): string {
  return new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function memberSince(t: number): string {
  return new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

export function pct(n: number, digits = 1): string {
  return `${n.toFixed(digits).replace(/\.0$/, '')}%`;
}

export function cx(...xs: (string | false | null | undefined)[]): string {
  return xs.filter(Boolean).join(' ');
}

export function maskEmail(e: string): string {
  const [u, d] = e.split('@');
  if (!d) return e;
  return `${u.slice(0, 1)}***@${d}`;
}

export function kmLabel(km: number): string {
  const mi = km * 0.621371;
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi).toLocaleString()} mi`;
}
