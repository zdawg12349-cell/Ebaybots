import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { markAllNotificationsRead, markNotificationRead, clearNotifications } from '../../../sim/actions';
import { NotifIcon } from '../../components/NotifIcon';
import { EmptyState } from '../../components/ui';
import { cx, ago } from '../../format';
import { TabHeader } from './MyBotBay';
import type { NotifType } from '../../../store/types';

const GROUPS: { id: string; label: string; types: NotifType[] | null }[] = [
  { id: 'all', label: 'All', types: null },
  { id: 'buying', label: 'Buying', types: ['outbid', 'won', 'lost', 'offer', 'price_drop', 'saved_search'] },
  { id: 'shipping', label: 'Shipping', types: ['shipping', 'delivered'] },
  { id: 'selling', label: 'Selling', types: ['sold'] },
  { id: 'messages', label: 'Messages', types: ['message'] },
];

export default function Notifications() {
  const list = useGame((s) => s.notifications);
  const now = useNow(15000);
  const [g, setG] = useState('all');
  const types = GROUPS.find((x) => x.id === g)?.types;
  const shown = list.filter((n) => !types || types.includes(n.type));
  const unread = list.filter((n) => !n.read).length;
  return (
    <div>
      <TabHeader
        title="Notifications"
        sub={unread ? `${unread} unread` : 'You’re all caught up'}
        action={
          list.length > 0 && (
            <div className="flex gap-2">
              <button className="btn-secondary btn-sm" onClick={markAllNotificationsRead} disabled={!unread}>
                <CheckCheck size={14} /> Mark all read
              </button>
              <button className="btn-ghost btn-sm" onClick={clearNotifications}>
                <Trash2 size={14} /> Clear
              </button>
            </div>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {GROUPS.map((x) => (
          <button key={x.id} className={cx('chip', g === x.id && 'chip-on')} onClick={() => setG(x.id)} aria-pressed={g === x.id}>
            {x.label}
          </button>
        ))}
      </div>
      {!shown.length ? (
        <EmptyState icon={<Bell size={26} />} title="No notifications" body="Outbid alerts, shipping updates, offers and messages show up here." />
      ) : (
        <ul className="card divide-y divide-line">
          {shown.map((n) => {
            const inner = (
              <>
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-surface-2">
                  <NotifIcon type={n.type} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className={cx('text-sm', !n.read ? 'font-bold' : 'font-medium')}>{n.title}</div>
                  {n.body && <div className="text-sm text-fg-2">{n.body}</div>}
                  <div className="mt-0.5 text-xs text-fg-3">{ago(n.t, now)}</div>
                </div>
                {!n.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-bb-orange-600" role="img" aria-label="Unread" />}
              </>
            );
            return (
              <li key={n.id}>
                {n.link ? (
                  <Link to={n.link} onClick={() => markNotificationRead(n.id)} className="flex gap-3 p-4 hover:bg-surface-2">
                    {inner}
                  </Link>
                ) : (
                  <button onClick={() => markNotificationRead(n.id)} className="flex w-full gap-3 p-4 text-left hover:bg-surface-2">
                    {inner}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
