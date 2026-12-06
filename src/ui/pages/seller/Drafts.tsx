import { Link } from 'react-router-dom';
import { FileText, Trash2, Pencil } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { deleteDraft } from '../../../sell/sell';
import { CONDITION_LABEL } from '../../../catalog';
import { ItemImage } from '../../components/ItemImage';
import { EmptyState } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { ago, money } from '../../format';

export default function Drafts() {
  const now = useNow(10000);
  const drafts = useGame((s) => s.drafts);
  const inventory = useGame((s) => s.inventory);
  const rows = [...drafts].sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <div>
      <HubHeader title="Drafts" sub="Listings you started but haven’t published. Drafts are saved in this browser." />
      {rows.length === 0 ? (
        <EmptyState
          icon={<FileText size={26} />}
          title="No drafts"
          body="Use “Save draft” while creating a listing to finish it later."
          action={
            <Link to="/sell" className="btn-primary">
              Create listing
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((d) => {
            const f = d.data;
            const inv = f.invId ? inventory.find((i) => i.id === f.invId) : undefined;
            const stale = !!inv && (!!inv.soldAt || !!inv.listingId);
            const price = f.format === 'bin' ? f.price : f.startPrice;
            return (
              <li key={d.id} className="card flex items-center gap-3 p-3">
                <ItemImage desc={f.photoIds[0] ? { kind: 'upload', id: f.photoIds[0] } : { kind: 'stock', itemId: f.itemId ?? 0 }} alt="" className="h-16 w-16 shrink-0 rounded-lg" localOnly />
                <div className="min-w-0 flex-1">
                  <div className="line-clamp-1 text-sm font-semibold">{f.title || 'Untitled draft'}</div>
                  <div className="text-xs text-fg-3">
                    {f.condition ? CONDITION_LABEL[f.condition] : 'No condition'} · {f.format === 'bin' ? 'Buy It Now' : 'Auction'}
                    {price ? ` · ${money(Number(price) || 0)}` : ''} · edited {ago(d.updatedAt, now)}
                  </div>
                  {stale && <div className="text-xs font-semibold text-bb-orange">This item is already listed or sold.</div>}
                </div>
                <Link to={`/sell/draft/${d.id}`} className="btn-secondary btn-sm">
                  <Pencil size={14} /> Continue
                </Link>
                <button
                  className="grid h-8 w-8 place-items-center rounded-lg text-fg-3 hover:bg-surface-2 hover:text-bb-red"
                  onClick={() => {
                    deleteDraft(d.id);
                    toast('Draft deleted');
                  }}
                  aria-label={`Delete draft ${f.title || 'Untitled'}`}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
