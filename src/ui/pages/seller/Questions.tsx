import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircleQuestion, Send, Sparkles } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import { answerQuestion } from '../../../sell/sell';
import { getBot } from '../../../bots/botGen';
import { getItem, CONDITION_LABEL, CONDITION_RANK } from '../../../catalog';
import { questionTopic } from '../../../bots/answers';
import type { Question, QuestionReaction } from '../../../store/types';
import type { UserListing } from '../../../sim/types';
import { BotAvatar } from '../../components/Avatar';
import { EmptyState } from '../../components/ui';
import { HubHeader } from './SellerHub';
import { ago, cx, money } from '../../format';

/**
 * A clear, honest answer drafted from the item as it really is (you inspected it when you
 * unboxed it). Honest matters: what you say in an answer counts as part of the listing.
 */
function suggestAnswer(q: Question, L: UserListing | undefined): string {
  if (!L) return '';
  const item = getItem(L.itemId);
  const truth = L.truth;
  const cond = CONDITION_LABEL[truth.condition].toLowerCase();
  const missing = truth.missing.length ? truth.missing.join(', ') : '';
  switch (questionTopic(q.text)) {
    case 'lowball':
    case 'price':
      return L.acceptsOffers ? 'That’s a bit low for me, but I’m open to offers. Send one with the Make Offer button!' : 'Sorry, the price is firm.';
    case 'shipping':
      return `Yes, I ship within ${L.handlingMin} minute${L.handlingMin === 1 ? '' : 's'} of payment, with tracking${L.shipping === 0 ? ', and shipping is free' : ''}.`;
    case 'combine':
      return 'Yes, I can combine shipping if you buy more than one item in the same checkout.';
    case 'available':
      return 'Yes, it’s still available. Buy it any time!';
    case 'smoke':
      return 'Yes, it comes from a clean, smoke-free home.';
    case 'authentic':
      return truth.scam === 'knockoff' ? 'No, it’s a replica, not an original. Priced to match.' : `Yes, it’s a genuine ${item.brand} item.`;
    case 'box':
      return truth.condition === 'NEW_IN_BOX' ? 'Yes, it’s factory sealed in the original box.' : 'It doesn’t come with the original retail box, but I pack it carefully.';
    case 'included':
      return missing ? `It does not include the ${missing}. Everything else shown in the photos is included.` : 'Yes, everything shown in the photos is included.';
    case 'battery':
      return truth.broken ? 'The battery doesn’t hold a charge. It’s sold for parts or repair.' : `The battery holds a charge fine for an item in ${cond} condition.`;
    case 'size':
      return `It measures about ${item.dims.map((d) => Math.round(d)).join(' × ')} cm.`;
    case 'works':
      return truth.broken ? 'No, it doesn’t work. It’s sold as-is for parts or repair.' : 'Yes, I tested it and it works as it should.';
    case 'condition':
      return CONDITION_RANK[truth.condition] >= CONDITION_RANK.LIKE_NEW
        ? `It’s in ${cond} condition with no flaws I can find.`
        : `It’s in ${cond} condition, so it has some wear from use. Nothing beyond what the photos show.`;
    case 'history':
      return 'I don’t have service records, but it’s in the condition described.';
    default:
      return 'Thanks for asking! It’s in the condition described, and I ship fast with tracking.';
  }
}

const KIND_STYLE: Record<QuestionReaction['kind'], { label: string; cls: string }> = {
  helpful: { label: 'Helpful answer', cls: 'bg-bb-green/12 text-bb-green' },
  ok: { label: 'Okay answer', cls: 'bg-bb-teal/12 text-bb-teal' },
  vague: { label: 'Vague answer', cls: 'bg-bb-orange/12 text-bb-orange' },
  rude: { label: 'Rude answer', cls: 'bg-bb-red/12 text-bb-red' },
  confusing: { label: 'Contradicts the listing', cls: 'bg-bb-red/12 text-bb-red' },
};

const OUTCOME: Record<NonNullable<QuestionReaction['outcome']>, string> = {
  bought: '🛒 Bought it',
  offer: '💬 Sent you an offer',
  watching: '👀 Watching it',
  bidding: '🔨 Coming to bid',
  passed: 'Passed',
  gone: 'Listing was gone',
};

const TIP: Partial<Record<QuestionReaction['kind'], string>> = {
  vague: 'Tip: answer exactly what they asked, e.g. “Yes, it comes with the charger.”',
  rude: 'Rude answers lose the sale, and other shoppers read them too.',
  confusing: 'Your answer didn’t match the listing. Keep answers honest: what you say counts as part of the listing.',
};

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
      <HubHeader
        title="Buyer questions"
        sub="Answer clearly and honestly: the bot who asked replies within a minute and decides a few minutes later. Answers show publicly on your listing, and other shoppers read them too."
      />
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
    toast('Answer posted', `It now shows on your listing. ${bot?.handle ?? 'The buyer'} will read it in a moment.`, 'success');
  };
  const re = q.reaction;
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
            <div className="mt-2 space-y-2">
              <p className="rounded-xl bg-bb-teal/10 px-3 py-2 text-sm">
                <span className="font-semibold">Your answer:</span> {q.answer}
              </p>
              {re && (
                <div className="space-y-1.5 text-sm" data-testid="answer-reaction">
                  {re.replied ? (
                    <p className="rounded-xl bg-surface-2 px-3 py-2 whitespace-pre-line">
                      <span className="font-semibold">{bot?.handle ?? 'Buyer'}:</span> {re.reply}
                    </p>
                  ) : (
                    <p className="text-xs text-fg-3">⏳ {bot?.handle ?? 'The buyer'} is reading your answer…</p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className={cx('rounded-full px-2 py-0.5 font-semibold', KIND_STYLE[re.kind].cls)} title={re.why}>
                      {KIND_STYLE[re.kind].label}
                    </span>
                    <span className="text-fg-3">{re.why}</span>
                    {re.outcome ? (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold" data-testid="answer-outcome">
                        {OUTCOME[re.outcome]}
                        {re.outcome === 'watching' && re.wantsAt !== undefined ? ` (would buy at ${money(re.wantsAt)})` : ''}
                      </span>
                    ) : re.replied ? (
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-semibold">🤔 Looking into it</span>
                    ) : null}
                    {q.threadId && q.threadId !== 'followed' && (
                      <Link to={`/my/messages/${q.threadId}`} className="link">
                        Open chat
                      </Link>
                    )}
                  </div>
                  {TIP[re.kind] && <p className="text-xs text-fg-3">{TIP[re.kind]}</p>}
                </div>
              )}
            </div>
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
