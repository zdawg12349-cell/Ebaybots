import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Boxes, Tag, AlertTriangle, CheckCircle2, Plus, Layers, Award, Hourglass, Zap } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { getItem, CONDITION_SHORT } from '../../../catalog';
import { scamLabel } from '../../../inventory/inventory';
import { truthPhoto } from '../../../images/photos';
import { ItemImage } from '../../components/ItemImage';
import { EmptyState, Modal } from '../../components/ui';
import { instantBlocker, instantOffer, instantSell } from '../../../sell/instantSell';
import { money, cx, dateShort, timeLeft } from '../../format';
import { GRADER, gradeBlocker, gradeName, gradeTag, inventoryValue } from '../../../sell/grading';
import type { InventoryItem } from '../../../store/types';
import { GradeModal } from './GradeModal';
import { TabHeader } from './MyBotBay';

type F = 'stock' | 'listed' | 'sold' | 'all';

export default function Inventory() {
  const inv = useGame((s) => s.inventory);
  const listings = useGame((s) => s.listings);
  const now = useNow(30000);
  const nav = useNavigate();
  const [f, setF] = useState<F>('stock');
  const [grading, setGrading] = useState<InventoryItem | null>(null);
  const [selling, setSelling] = useState<InventoryItem | null>(null);
  const rows = inv.map((i) => {
    const item = getItem(i.wrongItemId ?? i.itemId);
    const value = inventoryValue(i, now);
    const L = i.listingId ? listings.find((l) => l.id === i.listingId) : undefined;
    const state: F = i.soldAt ? 'sold' : L && L.status === 'active' ? 'listed' : 'stock';
    return { i, item, value, L, state };
  });
  const shown = rows.filter((r) => f === 'all' || r.state === f);
  const totalValue = rows.filter((r) => r.state !== 'sold').reduce((a, r) => a + r.value, 0);
  const totalCost = rows.filter((r) => r.state !== 'sold').reduce((a, r) => a + r.i.costBasis, 0);
  return (
    <div>
      <TabHeader
        title="Inventory"
        sub={
          <>
            Items you own. Est. value <strong>{money(totalValue)}</strong> vs. cost {money(totalCost)}{' '}
            <span className={totalValue >= totalCost ? 'text-bb-green' : 'text-bb-red'}>
              ({totalValue >= totalCost ? '+' : '−'}
              {money(Math.abs(totalValue - totalCost))})
            </span>
          </>
        }
        action={
          <div className="flex flex-wrap gap-2">
            {rows.filter((r) => r.state === 'stock').length > 1 && (
              <Link to="/sell/bulk" className="btn-primary btn-sm">
                <Layers size={14} /> List in bulk
              </Link>
            )}
            <Link to="/sell" className="btn-secondary btn-sm">
              <Plus size={14} /> Sell something from your closet
            </Link>
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {(['stock', 'listed', 'sold', 'all'] as F[]).map((x) => (
          <button key={x} className={cx('chip', f === x && 'chip-on')} onClick={() => setF(x)} aria-pressed={f === x}>
            {{ stock: 'In stock', listed: 'Listed for sale', sold: 'Sold', all: 'All' }[x]} ({rows.filter((r) => x === 'all' || r.state === x).length})
          </button>
        ))}
      </div>
      {!shown.length ? (
        <EmptyState
          icon={<Boxes size={26} />}
          title={f === 'stock' ? 'Nothing in stock' : 'Nothing here'}
          body="When you unbox a purchase and keep it, it lands here with its true condition, ready to resell."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ i, item, value, L, state }) => {
            const scam = scamLabel(i);
            const pl = value - i.costBasis;
            return (
              <article key={i.id} className="card flex flex-col overflow-hidden">
                <div className="relative">
                  <ItemImage desc={truthPhoto(i)} alt={i.title} className="aspect-[4/3] w-full" />
                  <span className={cx('badge absolute top-2 left-2', state === 'sold' ? 'bg-fg text-surface' : state === 'listed' ? 'bg-bb-violet-600 text-white' : 'bg-surface text-fg shadow')}>
                    {{ stock: 'In stock', listed: 'Listed', sold: 'Sold', all: '' }[state]}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-1 p-4">
                  <h3 className="line-clamp-2 text-sm font-semibold">{i.title}</h3>
                  <div className="text-xs text-fg-3">
                    True condition: <strong className="text-fg-2">{CONDITION_SHORT[i.condition]}</strong>
                    {i.missing.length > 0 && ` · missing ${i.missing.join(', ')}`}
                    {i.broken && ' · doesn’t work'}
                  </div>
                  {i.grade?.authentic && (
                    <div
                      className="mt-1 inline-flex w-fit items-center gap-1 rounded-full bg-bb-violet-600/10 px-2 py-0.5 text-xs font-bold text-bb-violet-600 dark:text-bb-violet-300"
                      data-testid="inv-grade"
                    >
                      <Award size={12} /> {gradeTag(i.grade.score)} · {gradeName(i.grade.score)} <span className="font-normal text-fg-3">#{i.grade.cert}</span>
                    </div>
                  )}
                  {i.grade && !i.grade.authentic && (
                    <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-bb-red">
                      <AlertTriangle size={12} /> {GRADER.name}: not genuine, returned ungraded
                    </div>
                  )}
                  {i.grading && (
                    <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-bb-teal" data-testid="inv-grading">
                      <Hourglass size={12} /> At {GRADER.name} · back in {timeLeft(Math.max(0, i.grading.readyAt - now))}
                    </div>
                  )}
                  {scam ? (
                    <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-bb-red">
                      <AlertTriangle size={12} /> {scam}
                    </div>
                  ) : (
                    i.source === 'purchase' && (
                      <div className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-bb-green">
                        <CheckCircle2 size={12} /> Genuine {item.brand}
                      </div>
                    )
                  )}
                  <dl className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-lg bg-surface-2 p-1.5">
                      <dt className="text-fg-3">Cost</dt>
                      <dd className="font-bold tabular-nums">{money(i.costBasis)}</dd>
                    </div>
                    <div className="rounded-lg bg-surface-2 p-1.5">
                      <dt className="text-fg-3">Est. value</dt>
                      <dd className="font-bold tabular-nums">{money(value)}</dd>
                    </div>
                    <div className="rounded-lg bg-surface-2 p-1.5">
                      <dt className="text-fg-3">P/L</dt>
                      <dd className={cx('font-bold tabular-nums', pl >= 0 ? 'text-bb-green' : 'text-bb-red')}>
                        {pl >= 0 ? '+' : '−'}
                        {money(Math.abs(pl))}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-fg-3">
                    <span>
                      {i.instantSold !== undefined
                        ? `Sold to BotBay (Instant Sell) for ${money(i.instantSold)}`
                        : `${i.source === 'closet' ? 'From your closet' : 'Bought'} ${dateShort(i.acquiredAt)}`}
                    </span>
                    {state === 'stock' && !i.grading && (
                      <span className="flex flex-wrap justify-end gap-1.5">
                        {!instantBlocker(i) && (
                          <button className="btn-secondary btn-sm" onClick={() => setSelling(i)} title="Sell it to BotBay right now">
                            <Zap size={13} /> Instant {money(instantOffer(i, now))}
                          </button>
                        )}
                        {!gradeBlocker(i) && (
                          <button className="btn-secondary btn-sm" onClick={() => setGrading(i)}>
                            <Award size={13} /> Grade it
                          </button>
                        )}
                        <button className="btn-primary btn-sm" onClick={() => nav(`/sell/inventory/${i.id}`)}>
                          <Tag size={13} /> Sell this
                        </button>
                      </span>
                    )}
                    {state === 'listed' && L && (
                      <Link to={`/itm/${L.id}`} className="btn-secondary btn-sm">
                        View listing
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <GradeModal key={grading?.id} inv={grading} onClose={() => setGrading(null)} />
      {selling && (
        <Modal
          open
          onClose={() => setSelling(null)}
          title="Instant Sell"
          size="sm"
          footer={
            <>
              <button className="btn-secondary" onClick={() => setSelling(null)}>
                Keep it
              </button>
              <button
                className="btn-primary"
                data-testid="instant-confirm"
                onClick={() => {
                  const r = instantSell(selling.id);
                  if (r.ok) toast(`Sold to BotBay for ${money(r.amount!)}`, selling.title, 'success', '/my/wallet');
                  else toast(r.error ?? 'Couldn’t sell it', undefined, 'error');
                  setSelling(null);
                }}
              >
                <Zap size={15} /> Sell now for {money(instantOffer(selling, now))}
              </button>
            </>
          }
        >
          <p className="text-sm text-fg-2">
            BotBay buys <strong className="text-fg">{selling.title}</strong> right now for <strong className="text-fg">{money(instantOffer(selling, now))}</strong>, no listing and no waiting.
          </p>
          <p className="mt-2 text-sm text-fg-2">
            It’s worth about {money(inventoryValue(selling, now))}, so listing it usually gets you more; Instant Sell is for when you need the money now. This can’t be undone.
          </p>
        </Modal>
      )}
      <p className="mt-6 text-xs text-fg-3">Trading and sports cards, comics, retro games, coins, paper money and action figures can be graded by {GRADER.name}: press “Grade it”.</p>
      <p className="mt-2 text-xs text-fg-3">Selling a fake as genuine, or overstating condition, gets “not as described” claims from buyers, and the BotBay Guarantee sides with the truth.</p>
    </div>
  );
}
