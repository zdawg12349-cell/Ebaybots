import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, ThumbsUp, ThumbsDown, Minus, Award } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { mySellerLevel, isTopRatedPlus, TRP_HANDLING } from '../../../sim/market';
import { ME } from '../../../sim/auction';
import { sellingLimits, FVF_RATE, TRP_DISCOUNT } from '../../../economy/economy';
import { getBot } from '../../../bots/botGen';
import { Progress, Stars, TopRatedPlusBadge } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { LEVEL_META, SellerLevelBadge } from './shared';
import { money, pct, ago, cx } from '../../format';

export default function Performance() {
  const now = useNow(10000);
  const sales = useGame((s) => s.sales);
  const feedback = useGame((s) => s.feedback);
  const stats = useGame((s) => s.stats);
  const listings = useGame((s) => s.listings);
  const level = mySellerLevel();
  const lim = sellingLimits();
  const completed = sales.filter((x) => x.status === 'completed' || x.status === 'delivered').length;
  const total = Math.max(1, sales.length);
  const defects = stats.lateShipments + stats.claimsAgainstMe;
  const defectRate = sales.length ? defects / total : 0;
  const fb = feedback.filter((f) => f.to === ME && f.role === 'seller');
  const pos = fb.filter((f) => f.rating === 'positive').length;
  const neu = fb.filter((f) => f.rating === 'neutral').length;
  const neg = fb.filter((f) => f.rating === 'negative').length;
  const negRate = fb.length ? neg / fb.length : 0;
  const gross = sales.reduce((a, x) => a + (x.status === 'cancelled' || x.status === 'returned' ? 0 : x.price), 0);
  const shipped = sales.filter((x) => x.shippedAt);
  const onTime = shipped.length ? shipped.filter((x) => !x.late).length / shipped.length : 0;
  const withStars = fb.filter((f) => f.stars);
  const avg = (k: 'described' | 'communication' | 'shippingTime' | 'shippingCost') => (withStars.length ? withStars.reduce((a, f) => a + (f.stars![k] ?? 0), 0) / withStars.length : 0);
  const active = listings.filter((l) => l.status === 'active');
  const activeValue = active.reduce((a, l) => a + l.price, 0);
  const trpCount = active.filter((l) => isTopRatedPlus(l)).length;
  // the fee each sale would have paid at the full rate, less what it did pay
  const trpSaved = sales.reduce((a, x) => a + Math.max(0, Math.round((x.price + x.shipping) * FVF_RATE * 100) / 100 - x.fvf), 0);

  const criteria = [
    { label: 'Completed sales', detail: `${completed} of 10 for Top Rated (3 for a first rating)`, ok: completed >= 10, value: Math.min(1, completed / 10) },
    { label: 'Sales volume', detail: `${money(gross)} of ${money(1000, { cents: false })}`, ok: gross >= 1000, value: Math.min(1, gross / 1000) },
    {
      label: 'Defect rate',
      detail: `${pct(defectRate * 100)} (late shipments + claims). Top Rated needs ≤ 5%, below 25% to stay in good standing.`,
      ok: sales.length > 0 && defectRate <= 0.05,
      value: 1 - Math.min(1, defectRate / 0.25),
      bad: defectRate > 0.25,
    },
    {
      label: 'Negative feedback',
      detail: `${neg} negative${fb.length ? ` (${pct(negRate * 100)})` : ''}. Top Rated needs none.`,
      ok: fb.length > 0 && neg === 0,
      value: 1 - Math.min(1, negRate / 0.15),
      bad: negRate > 0.15,
    },
  ];

  return (
    <div className="space-y-6">
      <HubHeader title="Performance" sub="Your seller level sets your selling limits and how high your listings show in search." />
      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <SellerLevelBadge level={level} />
          <p className="text-sm text-fg-2">{LEVEL_META[level].help}</p>
        </div>
        <ul className="mt-5 space-y-4">
          {criteria.map((c) => (
            <li key={c.label}>
              <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
                {c.ok ? <CheckCircle2 size={16} className="text-bb-green" /> : <Circle size={16} className={c.bad ? 'text-bb-red' : 'text-fg-3'} />}
                {c.label}
              </div>
              <Progress value={c.value} label={c.label} valueText={c.detail} color={c.bad ? 'bg-bb-red-600' : c.ok ? 'bg-bb-green-600' : 'bg-bb-teal-600'} />
              <div className="mt-1 text-xs text-fg-3">{c.detail}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="card p-5" aria-labelledby="trp-title">
        <h2 id="trp-title" className="mb-1 flex items-center gap-2 font-bold">
          <Award size={18} className="text-bb-violet" /> Top Rated Plus
        </h2>
        <p className="text-sm text-fg-2">
          As a Top Rated seller, any listing with 30-day returns and handling of {TRP_HANDLING} min or less is Top Rated Plus: it shows the <TopRatedPlusBadge small /> badge, buyers trust it a little
          more, and you pay {Math.round(TRP_DISCOUNT * 100)}% less final value fee when it sells.
        </p>
        <div className="mt-3 text-sm">
          {level === 'top' ? (
            <span className="font-semibold text-bb-green">
              You’re Top Rated: {trpCount} of {active.length} active listing{active.length === 1 ? '' : 's'} qualif{trpCount === 1 ? 'ies' : 'y'}.
            </span>
          ) : (
            <span className="text-fg-3">Reach Top Rated (the checklist above) to unlock it.</span>
          )}
          {trpSaved > 0 && <div className="mt-1 text-xs text-fg-3">Saved so far on Top Rated Plus sales: {money(trpSaved)} in fees.</div>}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-bold">Shipping</h2>
          <div className="grid grid-cols-3 gap-3 text-center">
            <Stat label="On-time" value={shipped.length ? pct(onTime * 100, 0) : '—'} />
            <Stat label="Late" value={String(stats.lateShipments)} tone={stats.lateShipments ? 'bad' : undefined} />
            <Stat label="Claims" value={String(stats.claimsAgainstMe)} tone={stats.claimsAgainstMe ? 'bad' : undefined} />
          </div>
          <p className="mt-3 text-xs text-fg-3">Turn on “Ship automatically” in Orders to never ship late.</p>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold">Selling limits</h2>
          <div className="space-y-3 text-sm">
            <div>
              <div className="mb-1 flex justify-between">
                <span>Active listings</span>
                <span className="tabular-nums">
                  {active.length} / {lim.items}
                </span>
              </div>
              <Progress value={active.length / lim.items} label="Active listings" valueText={`${active.length} of ${lim.items}`} />
            </div>
            <div>
              <div className="mb-1 flex justify-between">
                <span>Total listed value</span>
                <span className="tabular-nums">
                  {money(activeValue)} / {money(lim.amount, { cents: false })}
                </span>
              </div>
              <Progress value={activeValue / lim.amount} label="Total listed value" valueText={`${money(activeValue)} of ${money(lim.amount, { cents: false })}`} />
            </div>
            <p className="text-xs text-fg-3">Limits grow as your seller level goes up.</p>
          </div>
        </section>
      </div>

      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold">Feedback as a seller</h2>
          <Link to="/my/feedback" className="link text-xs">
            All feedback
          </Link>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2 text-sm">
            <Row icon={<ThumbsUp size={15} className="text-bb-green" />} label="Positive" n={pos} total={fb.length} />
            <Row icon={<Minus size={15} className="text-fg-3" />} label="Neutral" n={neu} total={fb.length} />
            <Row icon={<ThumbsDown size={15} className="text-bb-red" />} label="Negative" n={neg} total={fb.length} />
          </div>
          <div className="space-y-1.5 text-sm">
            <div className="text-xs font-semibold text-fg-3">Detailed seller ratings{withStars.length ? ` (${withStars.length})` : ''}</div>
            {(
              [
                ['Accurate description', 'described'],
                ['Communication', 'communication'],
                ['Shipping speed', 'shippingTime'],
                ['Shipping cost', 'shippingCost'],
              ] as const
            ).map(([l, k]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className="text-fg-2">{l}</span>
                {withStars.length ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Stars value={avg(k)} size={13} /> <span className="w-7 text-right tabular-nums">{avg(k).toFixed(1)}</span>
                  </span>
                ) : (
                  <span className="text-xs text-fg-3">No ratings yet</span>
                )}
              </div>
            ))}
          </div>
        </div>
        {fb.length > 0 && (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {fb.slice(0, 5).map((f) => (
              <li key={f.id} className="flex items-start gap-2 py-2 text-sm">
                {f.rating === 'positive' ? (
                  <ThumbsUp size={14} className="mt-0.5 shrink-0 text-bb-green" />
                ) : f.rating === 'negative' ? (
                  <ThumbsDown size={14} className="mt-0.5 shrink-0 text-bb-red" />
                ) : (
                  <Minus size={14} className="mt-0.5 shrink-0 text-fg-3" />
                )}
                <div className="min-w-0 flex-1">
                  <div>{f.comment}</div>
                  <div className="text-xs text-fg-3">
                    {getBot(f.from)?.handle ?? f.from} · {f.title} · {ago(f.t, now)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'bad' }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <div className={cx('text-xl font-black tabular-nums', tone === 'bad' && 'text-bb-red')}>{value}</div>
      <div className="text-xs text-fg-3">{label}</div>
    </div>
  );
}

function Row({ icon, label, n, total }: { icon: React.ReactNode; label: string; n: number; total: number }) {
  return (
    <div className="flex items-center gap-2">
      {icon}
      <span className="w-20">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full rounded-full bg-fg-3/60" style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
      </div>
      <span className="w-8 text-right tabular-nums">{n}</span>
    </div>
  );
}
