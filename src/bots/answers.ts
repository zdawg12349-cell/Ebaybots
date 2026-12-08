import { CONDITION_RANK, type Condition } from '../catalog/types';
import type { Bot } from './botGen';
import { applyTone } from './templates';
import { Rng, hashInts, WORLD_SEED } from '../lib/rng';

/*
 * How a bot takes the player's answer to its question, the way a real shopper would.
 *
 * A clear answer to what they asked makes them keener; a vague one ("see photos") doesn't help;
 * a rude one loses the sale; an answer that contradicts the listing makes them suspicious. A
 * price in the answer ("I can do $40") becomes an offer at that price, and an answer inviting
 * offers gets one.
 *
 * Bots can't check whether an answer is TRUE until the item arrives: what the player says in a
 * public answer counts as part of the listing, so "works perfectly" on a broken item or "no
 * scratches" on a worn one ends in a not-as-described claim (see saleProblem in brain.ts).
 */

export type QTopic = 'price' | 'lowball' | 'shipping' | 'combine' | 'available' | 'smoke' | 'authentic' | 'box' | 'included' | 'battery' | 'size' | 'works' | 'condition' | 'history' | 'other';

export type AnswerKind = 'helpful' | 'ok' | 'vague' | 'rude' | 'confusing';

/** Things an answer promises about the item, which the item then has to live up to. */
export type Claim = 'working' | 'new' | 'sealed' | 'flawless' | 'authentic' | 'complete';

export interface AnswerJudgement {
  kind: AnswerKind;
  /** a few words for the seller: how the answer came across */
  why: string;
  topic: QTopic;
  /** a price the seller named in the answer (below the listing price) */
  price?: number;
  /** the seller said yes to the price the bot asked for */
  acceptsAsk?: boolean;
  /** the seller invited an offer */
  invitesOffer?: boolean;
  /** the seller said the price is firm */
  firm?: boolean;
  claims: Claim[];
}

/** How much keener (or less keen) the asker is after the answer: a multiplier on what they'd pay. */
export const ANSWER_MOOD: Record<AnswerKind, number> = { helpful: 1.04, ok: 1, vague: 0.97, rude: 0, confusing: 0.9 };

/** What a question is about, from its wording. */
export function questionTopic(question: string): QTopic {
  const t = question.toLowerCase();
  if (/\$\s?\d/.test(t) && /(take|cash|shipped|buy)/.test(t)) return 'lowball';
  if (/(would you take|lowest|a bit less|best price)/.test(t)) return 'price';
  if (/combine/.test(t)) return 'combine';
  if (/still available/.test(t)) return 'available';
  if (/smoke/.test(t)) return 'smoke';
  if (/(authentic|genuine|cert\b|cert lookup)/.test(t)) return 'authentic';
  if (/(\bbox\b|papers)/.test(t)) return 'box';
  if (/(come with|include|charger|controller)/.test(t)) return 'included';
  if (/(battery|cycle count)/.test(t)) return 'battery';
  if (/(pit to pit|measure|true to size|run small|\bsize\b)/.test(t)) return 'size';
  if (/(working|\bwork|drive|whine|unlock|running|dead pixel|shutter|mining)/.test(t)) return 'works';
  if (/(scratch|flaw|crack|creas|stain|hole|wear|centering|closer shot|repaired|fungus|haze|condition)/.test(t)) return 'condition';
  if (/(serviced|set up|revision)/.test(t)) return 'history';
  if (/ship/.test(t)) return 'shipping';
  return 'other';
}

/** Words that show an answer is actually about the topic asked. */
const ON_TOPIC: Record<QTopic, RegExp> = {
  price: /(\$\s?\d|\d+\s?(dollars|bucks)|offer|firm|lowest|price|discount|less|deal|negotiable|obo)/,
  lowball: /(\$\s?\d|\d|offer|firm|lowest|price|low|deal|less|accept|take)/,
  shipping: /(ship|send|post|mail|today|tomorrow|minute|hour|tracking|dispatch|same day|right away|asap)/,
  combine: /(combine|combined|bundle|two|\b2\b|both|discount|together|one package|order discount|multiple)/,
  available: /(available|still|in stock|sold|yes)/,
  smoke: /(smok|pet|clean|home|house)/,
  authentic: /(authentic|genuine|real|legit|original|fake|replica|knock ?off|cert|receipt|proof|official)/,
  box: /(box|papers|packag|original|retail|without)/,
  included: /(include|come with|comes with|charger|controller|case|cable|accessor|everything|only|just the|cord|adapter|manual)/,
  battery: /(battery|health|%|cycle|charge|hold|\d)/,
  size: /(size|inch|"|cm|mm|\d|small|large|big|fit|true|measure|pit|wide|long|tall)/,
  works: /(work|function|tested|test|power|turns on|boots|runs|fine|issue|problem|perfect|broken|dead|unlock|pixel|whine|mining|shutter|\d)/,
  condition: /(scratch|flaw|crack|crease|stain|hole|wear|mark|dent|scuff|condition|mint|perfect|clean|damage|chip|repair|opened|centering|picture|fungus|haze|clear|spotless)/,
  history: /(serviced|service|set ?up|revision|model|year|month|week|recently|never|version|\d)/,
  other: /./,
};

const YES_NO = /^\W*(yes|yeah|yep|yup|no|nope|nah|sure|of course|definitely|absolutely|correct|it does|it is|they are|it doesn'?t|it isn'?t)\b/;
const VAGUE =
  /(idk|i don'?t know|dont know|not sure|no idea|dunno|see (the )?(description|listing|photos|pics|pictures)|check (the )?(description|listing|photos|pics|pictures)|read the (description|listing)|look at the (photos|pics|pictures)|in the (photos|pics|pictures|description))/;
const RUDE =
  /\b(stupid|idiot|dumb|moron|shut up|go away|get lost|stfu|wtf|screw you|f+u+c*k+|fk off|loser|clown|cheapskate|stop asking|leave me alone|don'?t waste my time|lol no|lmao no|are you blind|can'?t you read)\b/;
const FIRM =
  /(firm|no lower|not going lower|won'?t go lower|price is final|non[- ]?negotiable|not negotiable|no offers|can'?t go lower|cannot go lower|lowest i can|that'?s the lowest|not taking less|price stands)/;
const INVITE = /(make (me )?(an |a )?offer|send (me )?(an |a )?offer|best offer|open to offers|offers? (are )?welcome|\bobo\b|negotiable|happy to negotiate|use the offer button|make offer button)/;
const ACCEPT = /^\W*(yes|yeah|yep|sure|ok|okay|deal|done|fine|you got it|sounds good|i can do that|i'?ll take it|that works|alright)\b/;
const REJECT = /^\W*(no|nope|nah|sorry)\b|too low|can'?t do|cannot do|not that low|no way/;

/** True if `re` matches somewhere in `text` without a "not/no/never…" just before it. */
function saysPlainly(text: string, re: RegExp): boolean {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  for (const m of text.matchAll(g)) {
    const before = text.slice(Math.max(0, m.index! - 24), m.index!);
    if (!/\b(not|isn'?t|aren'?t|wasn'?t|doesn'?t|don'?t|never|without|hardly|barely)\s+(\w+\s+){0,2}$/.test(before)) return true;
  }
  return false;
}

const DISCLOSES_BROKEN = /((doesn'?t|does not|won'?t|will not|isn'?t|not) (work|working|power|turn on|function|boot|charge)|broken|dead|for parts|as[- ]is|faulty|defective)/;

/** What an answer (or any text) promises about the item. */
export function answerClaims(text: string): Claim[] {
  const t = text.toLowerCase();
  const out: Claim[] = [];
  if (
    !DISCLOSES_BROKEN.test(t) &&
    saysPlainly(t, /\b(works?|working|fully functional|functions (perfectly|fine|great|well)|tested and working|no issues|powers on|turns on|runs (fine|great|perfectly|well))\b/)
  )
    out.push('working');
  if (saysPlainly(t, /\b(brand[- ]new|never used|unused|new in box)\b/)) out.push('new');
  if (saysPlainly(t, /\b(sealed|unopened|never opened)\b/)) out.push('sealed');
  if (saysPlainly(t, /\b(flawless|perfect condition|mint|like new|no (scratches|flaws|marks|damage|dents|scuffs|stains|holes|cracks|creasing|creases|wear))\b/)) out.push('flawless');
  if (!/(replica|fake|knock ?off|inspired|reproduction)/.test(t) && saysPlainly(t, /\b(authentic|genuine|100% real|legit|real deal)\b/)) out.push('authentic');
  if (saysPlainly(t, /\b(complete|everything included|all (the )?(parts|pieces|accessories) (are )?included|nothing missing|comes with everything)\b/)) out.push('complete');
  return out;
}

/** The first dollar amount in a piece of text. */
function dollarsIn(t: string): number | undefined {
  const m = t.match(/\$\s?(\d{1,6}(?:\.\d{1,2})?)/) ?? t.match(/\b(?:do|take|accept|at|for|go to|go)\s+(\d{1,6}(?:\.\d{1,2})?)\b/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface AnswerListing {
  title: string;
  description: string;
  condition: Condition;
  price: number;
  acceptsOffers: boolean;
  format: 'bin' | 'auction';
}

/** Read the player's answer the way the bot who asked would. */
export function judgeAnswer(question: string, answer: string, L: AnswerListing): AnswerJudgement {
  const topic = questionTopic(question);
  const a = answer.toLowerCase().replace(/\s+/g, ' ').trim();
  const words = a.split(' ').filter(Boolean).length;
  const claims = answerClaims(a);
  const base = { topic, claims };

  if (RUDE.test(a)) return { ...base, kind: 'rude', why: 'Rude reply: they won’t buy from you' };

  // contradicting the listing itself is a red flag even before the item arrives
  const rank = CONDITION_RANK[L.condition];
  const listingText = `${L.title} ${L.description}`.toLowerCase();
  if (claims.includes('working') && L.condition === 'PARTS') return { ...base, kind: 'confusing', why: 'Says it works, but the listing says for parts' };
  if ((claims.includes('new') || claims.includes('sealed')) && rank <= CONDITION_RANK.USED) return { ...base, kind: 'confusing', why: 'Says new, but the listing says used' };
  if (claims.includes('flawless') && rank <= CONDITION_RANK.FAIR) return { ...base, kind: 'confusing', why: 'Says flawless, but the listing says worn' };
  if (claims.includes('authentic') && /(replica|knock ?off|inspired|reproduction)/.test(listingText)) return { ...base, kind: 'confusing', why: 'Says authentic, but the listing says replica' };

  const out: AnswerJudgement = { ...base, kind: 'vague', why: '' };
  // prices: the seller's own number, a yes to the bot's number, an invitation, or a firm no
  if (topic === 'price' || topic === 'lowball' || /\$\s?\d/.test(a)) {
    const asked = topic === 'lowball' ? dollarsIn(question.toLowerCase()) : undefined;
    if (asked && ACCEPT.test(a) && !REJECT.test(a)) {
      out.acceptsAsk = true;
      out.price = asked;
    } else {
      const named = dollarsIn(a);
      if (named && named < L.price) out.price = named;
    }
    if (FIRM.test(a)) out.firm = true;
    if (!out.firm && INVITE.test(a)) out.invitesOffer = true;
  } else if (INVITE.test(a)) out.invitesOffer = true;

  const answersIt = ON_TOPIC[topic].test(a) || (YES_NO.test(a) && !['battery', 'size', 'history'].includes(topic)) || out.price !== undefined || !!out.firm || !!out.invitesOffer;
  // "see the photos" instead of an answer (a long answer that mentions the photos is fine)
  const pointsAway = VAGUE.test(a) && words < 8;
  if (!answersIt || words < 1) return { ...out, kind: 'vague', why: pointsAway ? 'Pointed them back to the listing instead of answering' : 'Didn’t really answer what they asked' };
  if (words < 4 || pointsAway) return { ...out, kind: 'ok', why: pointsAway ? 'Answered, but sent them back to the photos' : 'Answered, but very briefly' };
  return { ...out, kind: 'helpful', why: 'Clear answer to what they asked' };
}

/* ───────────────────────── what the bot says back ───────────────────────── */

const REPLY: Record<AnswerKind, string[]> = {
  helpful: [
    'Thanks, that helps a lot! Looking into it now.',
    'Perfect, that’s what I needed to know. Looking into it.',
    'Great answer, thanks! I’m looking into it.',
    'Appreciate the quick reply! Checking my budget now.',
  ],
  ok: ['Ok, thanks. I’ll look into it.', 'Got it, thanks. Thinking about it.', 'Alright, thanks for answering. Looking into it.'],
  vague: ['Hmm, that doesn’t really answer my question, but ok.', 'Not quite what I asked… I’ll have another look at the listing.', 'Ok… I guess I’ll check the photos again.'],
  rude: ['Wow, no need to be rude. I’ll pass.', 'Ok then. Not buying from you.', 'That’s not how you talk to buyers. Bye.'],
  confusing: ['That doesn’t match what the listing says… which is it? I’ll pass for now.', 'The listing says something different. Not sure I trust that, so I’ll pass.'],
};

export type FollowUp = 'bought' | 'offer' | 'watching' | 'bidding' | 'passed' | 'price_high' | 'wants_price' | 'gone';

const FOLLOW: Record<FollowUp, string[]> = {
  bought: ['Just bought it, thanks for answering!', 'Bought it! Thanks for the quick reply.', 'Went ahead and bought it. Thanks!'],
  offer: ['Sent you an offer of {m}.', 'Just sent an offer for {m}. Hope that works!', 'Offer sent: {m}.'],
  watching: ['Added it to my watchlist. Might grab it later.', 'Watching it for now, still deciding.'],
  bidding: ['I’ll be bidding on it. Good luck to us both!', 'Planning to put in a bid.'],
  passed: ['Decided to pass for now, thanks anyway.', 'Going to hold off, thanks though.'],
  price_high: ['Still a bit more than I want to spend. Thanks though.', 'Can’t quite do that price, sorry. Thanks anyway.'],
  wants_price: ['Offers are turned off on this one. If you drop the price to {m}, I’ll buy it.', 'I’d buy it at {m}, but there’s no offer button. Lower it and it’s mine.'],
  gone: ['Thanks! Looks like it’s no longer available though.', 'Thanks for answering. Seems it’s gone already.'],
};

/** The bot's first reply to the answer ("looking into it"). */
export function answerReply(bot: Bot, kind: AnswerKind, seed: number, auction = false): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, seed, 0xa12));
  let text = r.pick(REPLY[kind]);
  if (auction && (kind === 'helpful' || kind === 'ok')) text = r.pick(['Thanks! Looking into it. I might put in a bid.', 'Thanks for answering! Looking into it before the auction ends.']);
  return applyTone(text, bot.tone, r, kind === 'rude' || kind === 'confusing' ? 'neg' : 'pos');
}

/** What the bot says once it has decided. */
export function followUpText(bot: Bot, what: FollowUp, seed: number, money?: string): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, seed, 0xa13));
  return applyTone(r.pick(FOLLOW[what]).replace('{m}', money ?? ''), bot.tone, r, what === 'passed' || what === 'price_high' ? 'neutral' : 'pos');
}
