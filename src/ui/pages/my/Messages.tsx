import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessagesSquare, Send, Trash2, ArrowLeft, Search } from 'lucide-react';
import { useGame } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { sendMessage, markThreadRead, deleteThread } from '../../../sim/actions';
import { getBot } from '../../../bots/botGen';
import { getListing } from '../../../sim/market';
import { ME } from '../../../sim/auction';
import { coverPhoto } from '../../../images/photos';
import { BotAvatar, MyAvatar, UserAvatar, userHandle } from '../../components/Avatar';
import { ItemImage } from '../../components/ItemImage';
import { EmptyState } from '../../components/ui';
import { cx, ago, timeOfDay, money } from '../../format';
import { TabHeader } from './MyBotBay';

const QUICK = ['Is this still available?', 'Can you combine shipping?', 'Any flaws I should know about?', 'Thanks!'];

export default function Messages() {
  const { sub } = useParams();
  const threads = useGame((s) => s.threads);
  const now = useNow(1000);
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const shown = threads.filter((t) => !q || t.subject.toLowerCase().includes(q.toLowerCase()) || userHandle(t.botId).toLowerCase().includes(q.toLowerCase()));
  const active = sub ? threads.find((t) => t.id === sub) : undefined;
  if (!threads.length)
    return (
      <div>
        <TabHeader title="Messages" />
        <EmptyState icon={<MessagesSquare size={26} />} title="No messages yet" body="Ask a seller a question from any listing. Bots reply in character, sometimes fast, sometimes not." />
      </div>
    );
  return (
    <div>
      <TabHeader title="Messages" sub={`${threads.length} conversation${threads.length > 1 ? 's' : ''}`} />
      <div className="card grid h-[min(72vh,720px)] grid-cols-[minmax(0,1fr)] overflow-hidden md:grid-cols-[300px_minmax(0,1fr)]">
        <div className={cx('flex min-h-0 min-w-0 flex-col border-r border-line', active && 'hidden md:flex')}>
          <div className="border-b border-line p-3">
            <div className="relative">
              <Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-fg-3" />
              <input className="input h-9 pl-8" placeholder="Search messages" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search messages" />
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto">
            {shown.map((t) => {
              const last = t.messages[t.messages.length - 1];
              const typing = (t.typingUntil ?? 0) > now && t.pendingReplies.length > 0;
              return (
                <li key={t.id}>
                  <Link to={`/my/messages/${t.id}`} className={cx('flex gap-3 border-b border-line px-3 py-3 transition hover:bg-surface-2', t.id === sub && 'bg-bb-teal-50 dark:bg-bb-teal/10')}>
                    <UserAvatar id={t.botId} size={38} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={cx('truncate text-sm', t.unread ? 'font-bold' : 'font-medium')}>{userHandle(t.botId)}</span>
                        <span className="shrink-0 text-[11px] text-fg-3">{ago(t.lastAt, now)}</span>
                      </div>
                      <div className="truncate text-xs text-fg-2">{t.subject}</div>
                      <div className={cx('truncate text-xs', t.unread ? 'font-semibold text-fg' : 'text-fg-3')}>
                        {typing ? <em className="text-bb-teal">typing…</em> : last ? `${last.from === ME ? 'You: ' : ''}${last.text}` : ''}
                      </div>
                    </div>
                    {t.unread > 0 && <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-bb-orange-600" role="img" aria-label={`${t.unread} unread`} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
        <div className={cx('min-h-0 min-w-0', !active && 'hidden md:block')}>
          {active ? (
            <ThreadView key={active.id} id={active.id} onBack={() => nav('/my/messages')} onDelete={() => (deleteThread(active.id), nav('/my/messages'))} />
          ) : (
            <div className="grid h-full place-items-center p-8 text-center text-sm text-fg-3">
              <div>
                <MessagesSquare className="mx-auto mb-2" size={28} />
                Select a conversation
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ThreadView({ id, onBack, onDelete }: { id: string; onBack: () => void; onDelete: () => void }) {
  const t = useGame((s) => s.threads.find((x) => x.id === id));
  const now = useNow(1000);
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const bot = t ? getBot(t.botId) : undefined;
  const L = t?.listingId ? getListing(t.listingId) : null;
  useEffect(() => {
    if (t?.unread) markThreadRead(id);
  }, [t?.unread, id]);
  const typing = !!t && (t.typingUntil ?? 0) > now && t.pendingReplies.length > 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [t?.messages.length, typing]);
  if (!t) return null;
  const canReply = !!bot;
  const send = (msg: string) => {
    if (!msg.trim() || !bot) return;
    sendMessage(t.botId, msg, t.listingId, { subject: t.subject });
    setText('');
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button className="rounded-full p-1.5 hover:bg-surface-2 md:hidden" onClick={onBack} aria-label="Back to conversations">
          <ArrowLeft size={18} />
        </button>
        {bot ? <BotAvatar bot={bot} size={36} /> : <UserAvatar id={t.botId} size={36} />}
        <div className="min-w-0 flex-1">
          {bot ? (
            <Link to={`/usr/${bot.id}`} className="block truncate font-semibold hover:underline">
              {bot.handle}
            </Link>
          ) : (
            <span className="font-semibold">{userHandle(t.botId)}</span>
          )}
          <div className="truncate text-xs text-fg-3">{t.subject}</div>
        </div>
        <button className="rounded-full p-2 text-fg-3 hover:bg-surface-2 hover:text-bb-red" onClick={onDelete} aria-label="Delete conversation">
          <Trash2 size={16} />
        </button>
      </div>
      {L && (
        <Link to={`/itm/${L.id}`} className="flex items-center gap-3 border-b border-line bg-surface-2 px-4 py-2 text-sm hover:bg-surface-3">
          <ItemImage desc={coverPhoto(L)} alt="" className="h-10 w-10 rounded-lg" />
          <span className="min-w-0 flex-1 truncate">{L.title}</span>
          <span className="font-semibold">{money(L.price)}</span>
        </Link>
      )}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {t.messages.map((m, i) => {
          const mine = m.from === ME;
          const showTime = i === 0 || m.t - t.messages[i - 1].t > 5 * 60_000;
          return (
            <div key={m.id}>
              {showTime && <div className="my-2 text-center text-[11px] text-fg-3">{timeOfDay(m.t)}</div>}
              <div className={cx('flex items-end gap-2', mine && 'flex-row-reverse')}>
                {mine ? <MyAvatar size={26} /> : <UserAvatar id={m.from} size={26} />}
                <div className={cx('max-w-[78%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap', mine ? 'rounded-br-md bg-bb-teal-600 text-white' : 'rounded-bl-md bg-surface-2 text-fg')}>
                  {m.text}
                </div>
              </div>
            </div>
          );
        })}
        {typing && (
          <div className="flex items-end gap-2">
            <UserAvatar id={t.botId} size={26} />
            <div className="flex gap-1 rounded-2xl rounded-bl-md bg-surface-2 px-3.5 py-3" role="status" aria-label={`${bot?.handle ?? 'They'} are typing`}>
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-fg-3" style={{ animationDelay: `${d * 0.15}s` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      {canReply ? (
        <div className="border-t border-line p-3">
          <div className="scrollbar-none mb-2 flex gap-1.5 overflow-x-auto">
            {QUICK.map((qq) => (
              <button key={qq} className="chip shrink-0 text-xs" onClick={() => send(qq)}>
                {qq}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send(text);
            }}
          >
            <input className="input flex-1" placeholder={`Message ${bot?.handle}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Message" />
            <button className="btn-primary" disabled={!text.trim()} aria-label="Send">
              <Send size={16} />
            </button>
          </form>
        </div>
      ) : (
        <div className="border-t border-line p-3 text-center text-xs text-fg-3">This is an automated message. Replies aren’t monitored.</div>
      )}
    </div>
  );
}
