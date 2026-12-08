import { useMemo, useState } from 'react';
import { Download, Coins, Wallet as WalletIcon, Info } from 'lucide-react';
import { useGame, START_WALLET, simNow } from '../../../store/game';
import { balanceSeries } from '../../../economy/economy';
import { MiniChart } from '../../components/MiniChart';
import { cx, money, dateTime } from '../../format';
import { TabHeader } from './MyBotBay';
import type { LedgerType } from '../../../store/types';
import { MoneyHelp, PayPlans } from './MoneyHelp';

const TYPE_LABEL: Record<LedgerType, string> = {
  start: 'Starting balance',
  purchase: 'Purchase',
  sale: 'Sale',
  fee_fvf: 'Final value fee',
  fee_promo: 'Promoted listing fee',
  refund_in: 'Refund received',
  refund_out: 'Refund issued',
  label: 'Shipping label',
  reward: 'Reward',
  bonus: 'Bonus',
  insurance: 'Shipping insurance',
  donation: 'Charity donation',
  coupon: 'Coupon',
  grading: 'Grading',
  store: 'Store subscription',
  instant_sale: 'Instant Sell',
  paylater: 'Pay in 4',
  late_fee: 'Late fee',
};

const GROUPS: { id: string; label: string; types: LedgerType[] | null }[] = [
  { id: 'all', label: 'All', types: null },
  { id: 'in', label: 'Money in', types: ['sale', 'instant_sale', 'refund_in', 'reward', 'bonus', 'start'] },
  { id: 'out', label: 'Purchases', types: ['purchase', 'paylater'] },
  { id: 'fees', label: 'Fees & labels', types: ['fee_fvf', 'fee_promo', 'label', 'insurance', 'coupon', 'grading', 'store', 'late_fee'] },
  { id: 'refunds', label: 'Refunds', types: ['refund_in', 'refund_out'] },
  { id: 'charity', label: 'Charity', types: ['donation'] },
];

function csvCell(s: string | number): string {
  const v = String(s);
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export default function WalletPage() {
  const ledger = useGame((s) => s.ledger);
  const wallet = useGame((s) => s.wallet);
  const botbucks = useGame((s) => s.botbucks);
  const [g, setG] = useState('all');
  const series = useMemo(() => {
    const b = balanceSeries(useGame.getState());
    return b.length ? [...b, { t: Math.max(simNow(), b[b.length - 1].t + 1), v: b[b.length - 1].v }] : b;
  }, [ledger]); // eslint-disable-line react-hooks/exhaustive-deps
  const types = GROUPS.find((x) => x.id === g)?.types;
  const rows = ledger.filter((l) => !types || types.includes(l.type));
  const sum = (ts: LedgerType[]) => ledger.filter((l) => ts.includes(l.type)).reduce((a, l) => a + l.amount, 0);
  const exportCsv = () => {
    const lines = [['Date', 'Type', 'Description', 'Amount', 'Reference'].join(',')];
    for (const l of [...ledger].reverse()) lines.push([new Date(l.t).toISOString(), TYPE_LABEL[l.type], l.memo, l.amount.toFixed(2), l.ref ?? ''].map(csvCell).join(','));
    // Generated and downloaded entirely in the browser.
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `botbay-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="space-y-6">
      <TabHeader
        title="Wallet & BotBucks"
        sub="Simulated money only. Everything you buy and sell moves through this balance."
        action={
          <button className="btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-fg-3">
            <WalletIcon size={14} /> BotBay balance
          </div>
          <div className="mt-1 text-3xl font-black tabular-nums">{money(wallet)}</div>
          <div className={cx('text-sm font-semibold', wallet >= START_WALLET ? 'text-bb-green' : 'text-bb-red')}>
            {wallet >= START_WALLET ? '+' : '−'}
            {money(Math.abs(wallet - START_WALLET))} vs. start
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-fg-3">
            <Coins size={14} className="text-bb-yellow" /> BotBucks
          </div>
          <div className="mt-1 text-3xl font-black tabular-nums">{money(botbucks)}</div>
          <div className="text-xs text-fg-3">Earn 2% back on every purchase. Use them at checkout.</div>
        </div>
        <div className="card space-y-1 p-5 text-sm">
          <div className="flex justify-between">
            <span className="text-fg-2">Sales</span>
            <span className="font-semibold text-bb-green tabular-nums">{money(sum(['sale']))}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-fg-2">Purchases</span>
            <span className="tabular-nums">{money(sum(['purchase']))}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-fg-2">Fees & labels</span>
            <span className="tabular-nums">{money(sum(['fee_fvf', 'fee_promo', 'label']))}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-fg-2">Refunds (net)</span>
            <span className="tabular-nums">{money(sum(['refund_in', 'refund_out']))}</span>
          </div>
        </div>
      </div>
      <PayPlans />
      <MoneyHelp />
      <section className="card p-5">
        <h2 className="mb-3 font-bold">Balance over time</h2>
        <MiniChart data={series} label="BotBay balance over time" stepped height={220} />
      </section>
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <h2 className="mr-2 font-bold">Ledger</h2>
          {GROUPS.map((x) => (
            <button key={x.id} className={cx('chip', g === x.id && 'chip-on')} onClick={() => setG(x.id)} aria-pressed={g === x.id}>
              {x.label}
            </button>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface-2 text-left text-xs text-fg-3">
              <tr>
                <th className="px-4 py-2 font-semibold">Date</th>
                <th className="px-4 py-2 font-semibold">Type</th>
                <th className="px-4 py-2 font-semibold">Description</th>
                <th className="px-4 py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.slice(0, 300).map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 whitespace-nowrap text-fg-3">{dateTime(l.t)}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{TYPE_LABEL[l.type]}</td>
                  <td className="max-w-md truncate px-4 py-2 text-fg-2" title={l.memo}>
                    {l.memo}
                  </td>
                  <td className={cx('px-4 py-2 text-right font-semibold whitespace-nowrap tabular-nums', l.amount >= 0 ? 'text-bb-green' : 'text-fg')}>
                    {l.amount >= 0 ? '+' : '−'}
                    {money(Math.abs(l.amount))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="p-6 text-center text-sm text-fg-3">No entries.</p>}
      </section>
      <p className="flex items-center gap-1.5 text-xs text-fg-3">
        <Info size={12} /> The CSV is generated in your browser and saved straight to your device.
      </p>
    </div>
  );
}
