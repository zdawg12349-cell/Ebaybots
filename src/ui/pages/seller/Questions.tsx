import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircleQuestion, Send, Sparkles } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { answerQuestion } from '../../../sell/sell';
import { getBot } from '../../../bots/botGen';
import { getItem, CONDITION_LABEL } from '../../../catalog';
import type { Question } from '../../../store/types';
import type { UserListing } from '../../../sim/types';
import { BotAvatar } from '../../components/Avatar';
import { EmptyState } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { ago, cx } from '../../format';

/** A helpful canned answer drafted from what the listing says. */
function suggestAnswer(q: Question, L: UserListing | undefined): string {
  if (!L) return '';
  const t = q.text.toLowerCase();
  const item = getItem(L.itemId);
  if (/ship|deliver|how long|fast/.test(t))
    return `I ship within ${L.handlingMin} minute${L.handlingMin === 1 ? '' : 's'} of payment with tracking${L.shipping === 0 ? ', and shipping is free' : ''}.`;
  if (/work|function|test/.test(t)) return L.condition === 'PARTS' ? 'No, it’s sold as-is for parts or repair. It does not work.' : 'Yes, fully tested and working.';
  if (/box|original|packag/.test(t))
    return L.condition === 'NEW_IN_BOX' ? 'Yes, it’s brand new and factory sealed in the original box.' : 'It doesn’t come with the original retail box, but I pack it carefully.';
  if (/authentic|real|genuine|fake/.test(t)) return `Yes, it’s a genuine ${item.brand} item.`;
  if (/return/.test(t))
    return L.returns === '30d' ? 'Yes, 30-day returns are accepted.' : 'I don’t accept returns for change of mind, but you’re covered by the BotBay Money Back Guarantee if it’s not as described.';
  if (/lower|offer|best price|deal|discount/.test(t)) return L.acceptsOffers ? 'Feel free to send an offer through the Make Offer button!' : 'The price is firm, sorry.';
  if (/condition|scratch|wear|flaw/.test(t)) return `It’s in ${CONDITION_LABEL[L.condition].toLowerCase()} condition, as shown in the photos.`;
  if (/include|come with|missing|cable|charger|accessor/.test(t)) return 'Everything that’s included is shown in the photos.';
  return 'Thanks for asking! Everything I know about it is in the description and photos.';
}

export default function Questions() {
  const now = useNow(5000);
  const questions = useGame((s) => s.questions);
  const listings = useGame((s) => s.listings);
  const [tab, setTab] = useState<'open' | 'answered'>('open');
  const open = questions.filter((q) => !q.answer).sort((a, b) => b.t - a.t);
  const done = questions.filter((q) => q.answer).sort((a, b) => (b.answeredAt ?? 0) - (a.answeredAt ?? 0));
  const rows = tab === 'open' ? open : done;
  return (
    <div>
      <HubHeader title="Buyer questions" sub="Answered questions show publicly on your listing and help bots decide to buy." />
      <div className="mb-4 flex gap-1">
        <button className={cx('chip', tab === 'open' && 'chip-on')} onClick={() => setTab('open')} aria-pressed={tab === 'open'}>
          Unanswered {open.length > 0 && <span className="ml-1 opacity-70">{open.length}</span>}
        </button>
        <button className={cx('chip', tab === 'answered' && 'chip-on')} onClick={() => setTab('answered')} aria-pressed={tab === 'answered'}>
          Answered
        </button>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          icon={<MessageCircleQuestion size={26} />}
          title={tab === 'open' ? 'No questions waiting' : 'No answered questions yet'}
          body="Bots ask about shipping, condition and what’s included. Quick, honest answers sell items."
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((q) => (
            <QuestionCard key={q.id} q={q} L={listings.find((l) => l.id === q.listingId)} now={now} />
          ))}
        </ul>
      )}
    </div>
  );
}

function QuestionCard({ q, L, now }: { q: Question; L: UserListing | undefined; now: number }) {
  const bot = getBot(q.botId);
  const [text, setText] = useState('');
  const send = () => {
    if (!text.trim()) return;
    answerQuestion(q.id, text);
    toast('Answer posted', 'It now shows on your listing.', 'success');
  };
  return (
    <li className="card p-4">
      <div className="flex items-start gap-3">
        <BotAvatar bot={bot} size={34} />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-fg-3">
            <span className="font-semibold text-fg">{bot?.handle ?? 'bot'}</span> asked {ago(q.t, now)} about{' '}
            {L ? (
              <Link to={`/itm/${L.id}`} className="link">
                {L.title}
              </Link>
            ) : (
              'a listing'
            )}
          </div>
          <p className="mt-1 font-medium whitespace-pre-line">“{q.text}”</p>
          {q.answer ? (
            <p className="mt-2 rounded-xl bg-bb-teal/10 px-3 py-2 text-sm">
              <span className="font-semibold">Your answer:</span> {q.answer}
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              <textarea
                className="input min-h-20"
                value={text}
                maxLength={600}
                onChange={(e) => setText(e.target.value)}
                placeholder="Write a public answer…"
                aria-label={`Answer ${bot?.handle ?? 'bot'}`}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-primary btn-sm" onClick={send} disabled={!text.trim()}>
                  <Send size={14} /> Post answer
                </button>
                <button className="btn-ghost btn-sm" onClick={() => setText(suggestAnswer(q, L))}>
                  <Sparkles size={14} className="text-bb-violet" /> Suggest an answer
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
