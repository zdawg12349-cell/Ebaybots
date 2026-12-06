import { Link } from 'react-router-dom';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { CASE_REASON_LABEL } from '../../../store/types';
import { userHandle } from '../../components/Avatar';
import { EmptyState } from '../../components/ui';
import { cx, ago, money } from '../../format';
import { TabHeader } from './MyBotBay';
import { caseStatusLabel, caseOutcomeForMe, caseRefunded } from '../../../returns/labels';

export default function Returns() {
  const cases = useGame((s) => s.cases);
  const purchases = useGame((s) => s.purchases);
  const sales = useGame((s) => s.sales);
  const now = useNow(5000);
  if (!cases.length)
    return (
      <div>
        <TabHeader title="Returns & cases" />
        <EmptyState
          icon={<RotateCcw size={26} />}
          title="No returns or cases"
          body="If an item isn’t as described, open a return from your purchase. If the seller won’t help, ask BotBay to step in."
          action={
            <Link to="/help/returns" className="btn-secondary">
              How returns work
            </Link>
          }
        />
      </div>
    );
  return (
    <div>
      <TabHeader title="Returns & cases" sub="Buyer returns you opened and claims buyers opened against you." />
      <ul className="card divide-y divide-line">
        {cases.map((c) => {
          const title = c.role === 'buyer' ? purchases.find((p) => p.id === c.purchaseId)?.title : sales.find((s) => s.id === c.saleId)?.title;
          const closed = c.status.startsWith('closed');
          const iWon = caseOutcomeForMe(c);
          const refunded = caseRefunded(c);
          return (
            <li key={c.id}>
              <Link to={`/case/${c.id}`} className="flex flex-wrap items-center gap-3 p-4 hover:bg-surface-2">
                <span
                  className={cx(
                    'grid h-10 w-10 place-items-center rounded-full',
                    c.role === 'buyer' ? 'bg-bb-teal-50 text-bb-teal dark:bg-bb-teal/15' : 'bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/20',
                  )}
                >
                  {c.role === 'buyer' ? <RotateCcw size={18} /> : <ShieldCheck size={18} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-fg-3 uppercase">{c.role === 'buyer' ? 'Your return' : 'Claim against you'}</div>
                  <div className="truncate text-sm font-medium">{title ?? 'Item'}</div>
                  <div className="text-xs text-fg-3">
                    {CASE_REASON_LABEL[c.reason]} · with {userHandle(c.counterpartyId)} · opened {ago(c.createdAt, now)}
                  </div>
                </div>
                <div className="text-right">
                  <span className={cx('badge', !closed ? 'bg-orange-50 text-bb-orange dark:bg-orange-500/10' : iWon ? 'bg-green-50 text-bb-green dark:bg-green-500/10' : 'bg-surface-2 text-fg-2')}>
                    {caseStatusLabel(c)}
                  </span>
                  {refunded > 0 && (
                    <div className="mt-1 text-xs text-fg-3">
                      {money(refunded)} {c.role === 'buyer' ? 'refunded to you' : 'refunded to buyer'}
                    </div>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
