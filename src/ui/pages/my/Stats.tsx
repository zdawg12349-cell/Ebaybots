import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  PackageOpen,
  BadgeDollarSign,
  Handshake,
  Crosshair,
  TrendingUp,
  ShieldAlert,
  Frown,
  ShieldCheck,
  BadgeCheck,
  Siren,
  Store,
  Award,
  Gem,
  Boxes,
  Eye,
  Star,
  MessagesSquare,
  Trophy,
  Rocket,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import { useGame, START_WALLET, simNow } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { computeStats, balanceSeries, ACHIEVEMENTS } from '../../../economy/economy';
import { MiniChart } from '../../components/MiniChart';
import { cx, money, dateShort, pct } from '../../format';
import { TabHeader } from './MyBotBay';

const ICON: Record<string, LucideIcon> = {
  ShoppingBag,
  PackageOpen,
  BadgeDollarSign,
  Handshake,
  Crosshair,
  TrendingUp,
  ShieldAlert,
  Frown,
  ShieldCheck,
  BadgeCheck,
  Siren,
  Store,
  Award,
  Gem,
  Boxes,
  Eye,
  Star,
  MessagesSquare,
  Trophy,
  Rocket,
};
const LEVEL: Record<string, string> = { new: 'New seller', below: 'Below standard', above: 'Above standard', top: 'Top Rated' };

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-fg-3">{label}</div>
      <div className={cx('mt-0.5 text-xl font-black tabular-nums', tone === 'good' && 'text-bb-green', tone === 'bad' && 'text-bb-red')}>{value}</div>
      {sub && <div className="text-xs text-fg-3">{sub}</div>}
    </div>
  );
}

export default function Stats() {
  const ledger = useGame((s) => s.ledger);
  const achievements = useGame((s) => s.achievements);
  const st = useGame((s) => s.stats);
  useGame((s) => s.inventory.length + s.sales.length);
  useNow(10000);
  const s = computeStats();
  const series = useMemo(() => {
    const b = balanceSeries(useGame.getState());
    return b.length ? [...b, { t: Math.max(simNow(), b[b.length - 1].t + 1), v: b[b.length - 1].v }] : b;
  }, [ledger]); // eslint-disable-line react-hooks/exhaustive-deps
  const unlocked = ACHIEVEMENTS.filter((a) => achievements[a.id]).length;
  return (
    <div className="space-y-6">
      <TabHeader title="Stats & achievements" sub="How your trading career is going." />
      <section className="card flex flex-wrap items-end justify-between gap-6 p-6">
        <div>
          <div className="text-sm font-semibold text-fg-3">Net worth</div>
          <div className="text-5xl font-black tracking-tight tabular-nums">{money(s.netWorth)}</div>
          <div className={cx('mt-1 text-sm font-bold', s.pl >= 0 ? 'text-bb-green' : 'text-bb-red')}>
            {s.pl >= 0 ? '▲ +' : '▼ −'}
            {money(Math.abs(s.pl))} ({pct((s.pl / s.startWorth) * 100)}) since you started
          </div>
          <div className="mt-0.5 text-xs text-fg-3">
            You began with {money(START_WALLET)} cash and a closet worth {money(Math.max(0, s.startWorth - START_WALLET))}.
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-6 text-sm">
          <div>
            <dt className="text-fg-3">Cash</dt>
            <dd className="font-bold tabular-nums">{money(s.wallet)}</dd>
          </div>
          <div>
            <dt className="text-fg-3">Inventory</dt>
            <dd className="font-bold tabular-nums">{money(s.invValue)}</dd>
          </div>
          <div>
            <dt className="text-fg-3">Seller level</dt>
            <dd className="font-bold">{LEVEL[s.sellerLevel]}</dd>
          </div>
        </dl>
      </section>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Realized flip profit" value={`${s.realized >= 0 ? '+' : '−'}${money(Math.abs(s.realized))}`} tone={s.realized >= 0 ? 'good' : 'bad'} sub={`${s.flips.length} resold items`} />
        <Stat label="Total spent" value={money(s.spent)} sub={`${s.purchasesCount} purchases`} />
        <Stat label="Sales revenue" value={money(s.earned)} sub={`${s.salesCount} sales`} />
        <Stat label="Fees & labels paid" value={money(s.fees)} />
        <Stat label="Sell-through rate" value={pct(s.sellThrough * 100, 0)} sub="Ended listings that sold" />
        <Stat label="Refunds received" value={money(s.refunds)} />
        <Stat label="Scams avoided" value={String(s.scamsAvoided)} sub="Reported or caught by authentication" tone="good" />
        <Stat label="Scams fallen for" value={String(s.scamsFallenFor)} tone={s.scamsFallenFor ? 'bad' : undefined} />
        <Stat label="Cases won / lost" value={`${st.casesWon} / ${st.casesLost}`} />
        <Stat label="Claims against you" value={String(st.claimsAgainstMe)} />
        <Stat label="Auction snipes" value={String(st.snipes)} sub="Wins in the last 10 seconds" />
        <Stat label="Packages unboxed" value={String(st.unboxed)} />
      </div>
      <section className="card p-5">
        <h2 className="mb-3 font-bold">Cash balance</h2>
        <MiniChart data={series} label="Cash balance over time" stepped />
      </section>
      <section className="card overflow-hidden">
        <h2 className="border-b border-line p-4 font-bold">Best & worst flips</h2>
        {s.flips.length === 0 ? (
          <p className="p-6 text-center text-sm text-fg-3">
            Buy low, sell high: resell something from your{' '}
            <Link to="/my/inventory" className="link">
              inventory
            </Link>{' '}
            to see your flips here.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs text-fg-3">
              <tr>
                <th className="px-4 py-2 font-semibold">Item</th>
                <th className="px-4 py-2 text-right font-semibold">Cost</th>
                <th className="px-4 py-2 text-right font-semibold">Net sale</th>
                <th className="px-4 py-2 text-right font-semibold">Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...s.flips.slice(0, 5), ...(s.flips.length > 5 ? s.flips.slice(-3) : [])].map((f) => (
                <tr key={f.saleId}>
                  <td className="max-w-xs truncate px-4 py-2">
                    <Link to={`/sale/${f.saleId}`} className="hover:underline">
                      {f.title}
                    </Link>
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">{money(f.cost)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{money(f.net)}</td>
                  <td className={cx('px-4 py-2 text-right font-bold tabular-nums', f.profit >= 0 ? 'text-bb-green' : 'text-bb-red')}>
                    {f.profit >= 0 ? '+' : '−'}
                    {money(Math.abs(f.profit))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section>
        <h2 className="mb-3 text-lg font-bold">
          Achievements{' '}
          <span className="text-sm font-medium text-fg-3">
            ({unlocked}/{ACHIEVEMENTS.length})
          </span>
        </h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {ACHIEVEMENTS.map((a) => {
            const t = achievements[a.id];
            const I = ICON[a.icon] ?? Trophy;
            return (
              <li key={a.id} className={cx('card flex gap-3 p-4', !t && 'border-dashed bg-surface-2')}>
                <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl', t ? 'bg-gradient-to-br from-amber-300 to-bb-orange-600 text-white shadow' : 'bg-surface-3 text-fg-3')}>
                  {t ? <I size={20} /> : <Lock size={18} />}
                </span>
                <div className="min-w-0">
                  <div className={cx('text-sm font-bold', !t && 'text-fg-2')}>{a.title}</div>
                  <div className="text-xs text-fg-2">{a.desc}</div>
                  {t ? <div className="mt-1 text-[11px] font-semibold text-bb-green">Unlocked {dateShort(t)}</div> : <div className="mt-1 text-[11px] font-semibold text-fg-3">Locked</div>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
