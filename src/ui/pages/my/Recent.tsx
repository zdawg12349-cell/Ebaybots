import { Link } from 'react-router-dom';
import { History, Trash2 } from 'lucide-react';
import { useGame } from '../../../store/game';
import { getListing } from '../../../sim/market';
import { clearViewed } from '../../../sim/actions';
import { ListingCard } from '../../components/ListingCard';
import { EmptyState } from '../../components/ui';
import { TabHeader } from './MyBotBay';

export default function Recent() {
  const viewed = useGame((s) => s.viewed);
  const items = viewed.map((v) => getListing(v.listingId)).filter((L): L is NonNullable<typeof L> => !!L);
  return (
    <div>
      <TabHeader
        title="Recently viewed"
        sub={`${items.length} item${items.length === 1 ? '' : 's'}`}
        action={
          items.length > 0 && (
            <button className="btn-secondary btn-sm" onClick={clearViewed}>
              <Trash2 size={14} /> Clear history
            </button>
          )
        }
      />
      {items.length ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 xl:grid-cols-4">
          {items.map((L) => (
            <ListingCard key={L.id} L={L} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<History size={26} />}
          title="Nothing here yet"
          body="Items you look at show up here so you can find them again."
          action={
            <Link to="/" className="btn-primary">
              Start browsing
            </Link>
          }
        />
      )}
    </div>
  );
}
