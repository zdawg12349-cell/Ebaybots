import { Link } from 'react-router-dom';
import { Bookmark, Bell, BellOff, Trash2, Users, Search } from 'lucide-react';
import { useGame } from '../../../store/game';
import { deleteSavedSearch, toggleSavedSearchNotify, describeFilters, toggleSaveSeller, markSavedSearchSeen } from '../../../sim/actions';
import { getBot } from '../../../bots/botGen';
import { pickListings } from '../../../search/query';
import { searchHref } from '../../searchUrl';
import { BotAvatar } from '../../components/Avatar';
import { EmptyState, TopRatedBadge } from '../../components/ui';
import { compact, dateShort } from '../../format';
import { TabHeader } from './MyBotBay';

export default function Saved() {
  const searches = useGame((s) => s.savedSearches);
  const sellers = useGame((s) => s.savedSellers);
  return (
    <div className="space-y-8">
      <section>
        <TabHeader title="Saved searches" sub="We’ll notify you when new listings match." />
        {!searches.length ? (
          <EmptyState
            icon={<Bookmark size={26} />}
            title="No saved searches"
            body="Run a search and click “Save this search” to get alerts for new matches."
            action={
              <Link to="/search" className="btn-primary">
                Search
              </Link>
            }
          />
        ) : (
          <ul className="card divide-y divide-line">
            {searches.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
                <Search size={18} className="text-fg-3" />
                <div className="min-w-0 flex-1">
                  <Link to={searchHref(s.filters)} onClick={() => markSavedSearchSeen(s.id)} className="font-semibold hover:underline">
                    {s.name}
                  </Link>
                  {s.newIds.length > 0 && <span className="ml-2 badge bg-bb-orange-600 text-white">{s.newIds.length} new</span>}
                  <div className="text-xs text-fg-3">
                    {describeFilters(s.filters)} · saved {dateShort(s.createdAt)}
                  </div>
                </div>
                <button className="btn-ghost btn-sm" onClick={() => toggleSavedSearchNotify(s.id)} aria-pressed={s.notify} title={s.notify ? 'Turn off alerts' : 'Turn on alerts'}>
                  {s.notify ? <Bell size={15} className="text-bb-teal" /> : <BellOff size={15} />} {s.notify ? 'Alerts on' : 'Alerts off'}
                </button>
                <button className="btn-ghost btn-sm text-fg-3 hover:text-bb-red" onClick={() => deleteSavedSearch(s.id)} aria-label={`Delete saved search ${s.name}`}>
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <TabHeader level={2} title="Saved sellers" sub="Shops you follow." />
        {!sellers.length ? (
          <EmptyState icon={<Users size={26} />} title="No saved sellers" body="Save a seller from their profile or a listing to find their shop again quickly." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {sellers.map((id) => {
              const b = getBot(id);
              if (!b) return null;
              const count = pickListings((L) => L.sellerId === b.id, 200).length;
              return (
                <li key={id} className="card flex items-center gap-3 p-4">
                  <BotAvatar bot={b} size={48} />
                  <div className="min-w-0 flex-1">
                    <Link to={`/usr/${b.id}`} className="block truncate font-semibold hover:underline">
                      {b.storeName ?? b.handle}
                    </Link>
                    <div className="flex items-center gap-2 text-xs text-fg-3">
                      {compact(b.feedbackScore)} feedback · {b.positivePct}% · {count} items {b.sellerLevel === 'top' && <TopRatedBadge small />}
                    </div>
                  </div>
                  <button className="btn-ghost btn-sm text-fg-3" onClick={() => toggleSaveSeller(id)}>
                    Unsave
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
