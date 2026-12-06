import { Rng, hashInts, hashStr, WORLD_SEED } from '../lib/rng';
import type { ItemType, Condition } from '../catalog/types';
import { CONDITION_LABEL } from '../catalog/types';
import type { Bot, Tone, Personality } from './botGen';
import type { Listing } from '../sim/types';
import { money } from '../store/game';

/* ───────────────────────── tone ───────────────────────── */

const EMOJI_POS = ['😊', '👍', '🙌', '✨', '📦', '🔥', '💯', '🤝', '😄'];
const EMOJI_NEG = ['😕', '🙄', '😬', '🤷', '😤'];

function typoify(s: string, r: Rng): string {
  let out = s
    .replace(/\byou\b/gi, 'u')
    .replace(/\bplease\b/gi, 'pls')
    .replace(/\bthanks\b/gi, 'thx')
    .replace(/\bbecause\b/gi, 'cuz')
    .replace(/'/g, '')
    .replace(/’/g, '');
  out = out
    .split(' ')
    .map((w) => {
      if (w.length > 4 && r.chance(0.12)) {
        const i = r.int(1, w.length - 3);
        return w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
      }
      return w;
    })
    .join(' ');
  return r.chance(0.6) ? out.toLowerCase().replace(/[.!]+(\s|$)/g, r.chance(0.5) ? ' ' : '.. ') : out;
}

export function applyTone(text: string, tone: Tone, r: Rng, sentiment: 'pos' | 'neg' | 'neutral' = 'neutral', name?: string): string {
  switch (tone) {
    case 'formal':
      return `${r.pick(['Hello', 'Good day', 'Greetings'])}${name ? ' ' + name : ''},\n\n${text}\n\n${r.pick(['Kind regards', 'Best regards', 'Sincerely', 'With thanks'])}.`;
    case 'friendly':
      return `${r.pick(['Hi there!', 'Hey!', 'Hi!', 'Hello friend!'])} ${text} ${r.pick(['Thanks so much!', 'Have a great day!', 'Cheers!', 'Thank you!'])}`;
    case 'emoji':
      return `${text} ${r.pick(sentiment === 'neg' ? EMOJI_NEG : EMOJI_POS)}${r.chance(0.5) ? r.pick(EMOJI_POS) : ''}`;
    case 'typo':
      return typoify(text, r);
    case 'terse': {
      const first = text
        .split(/(?<=[.!?])\s+/)
        .slice(0, 2)
        .join(' ');
      return first.replace(/^(Hi|Hello|Hey)[^a-z]*\s*/i, '');
    }
    case 'grumpy':
      return text.replace(/^(Hi|Hello|Hey)[^.!]*[.!]\s*/i, '') + (r.chance(0.5) ? ' ' + r.pick(['Read the listing.', 'Thanks.', 'That’s it.', 'No lowballs.']) : '');
    case 'casual':
    default: {
      const pre = r.chance(0.5) ? r.pick(['hey, ', 'yo, ', 'Hey — ', '']) : '';
      // "hey, would you…" rather than "hey, Would you…" (but keep "I")
      const body = pre.endsWith(', ') && !/^I\b/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;
      return `${pre}${body}${r.chance(0.3) ? ' ' + r.pick(['no worries', 'lmk', 'cheers', '👍']) : ''}`;
    }
  }
}

/* ───────────────────────── item knowledge ───────────────────────── */

export const INCLUDED: Partial<Record<string, string[]>> = {
  console: ['console', 'controller', 'HDMI cable', 'power cord'],
  handheld: ['handheld', 'charging dock', 'charger', 'Joy grips'],
  controller: ['controller', 'USB-C cable'],
  phone: ['phone', 'charging cable', 'SIM tool'],
  tablet: ['tablet', 'charger', 'stylus'],
  laptop: ['laptop', 'charger'],
  camera: ['camera body', 'battery', 'charger', 'body cap', 'strap'],
  lens: ['lens', 'front lens cap', 'lens hood'],
  headphones: ['headphones', 'carrying case', 'audio cable'],
  earbuds: ['earbuds', 'charging case', 'charging cable', 'extra ear tips'],
  speaker: ['speaker', 'charging cable'],
  watch: ['watch', 'original box', 'papers', 'extra links'],
  gpu: ['graphics card', 'support bracket', 'power adapter'],
  drone: ['drone', 'remote controller', 'spare propellers', 'battery'],
  guitar: ['guitar', 'tremolo arm', 'case'],
  synth: ['instrument', 'power supply'],
  pedal: ['pedal', 'power supply'],
  screen: ['display', 'stand', 'remote'],
  drill: ['tool', 'battery', 'charger'],
  sneaker: ['pair of sneakers', 'original box', 'extra laces'],
  bag: ['bag', 'dust bag', 'shoulder strap'],
};

const FLAWS: Record<Condition, string[]> = {
  NEW_IN_BOX: ['factory sealed', 'never opened', 'still in the shrink wrap'],
  NEW_OTHER: ['opened to check it but never used', 'box has a small ding, item is untouched', 'open box, all accessories still bagged'],
  LIKE_NEW: ['used a handful of times, no visible wear', 'looks basically new', 'no scratches that I can see'],
  USED: ['some light scratches from normal use', 'minor scuffs on the corners', 'normal signs of use, works great', 'a few surface marks, see photos'],
  FAIR: ['heavy wear on the edges', 'noticeable scratches and a small dent', 'pretty beat up cosmetically but it works', 'discoloration and scuffs all over'],
  PARTS: ['does not power on', 'sold for parts or repair only', 'not working, no idea what’s wrong with it', 'cracked and won’t turn on'],
};

export function conditionNote(L: Listing, bot: Bot | null): string {
  const r = new Rng(hashInts(WORLD_SEED, L.descSeed, 31));
  if (L.vague) return r.pick(['See photos.', 'As pictured.', 'Good.', 'Works.']);
  const base = r.pick(FLAWS[L.condition]);
  if (bot?.personality === 'scammer') return r.pick(['100% brand new!!', 'perfect condition never used', 'mint mint mint']);
  return base.charAt(0).toUpperCase() + base.slice(1) + '.';
}

/* ───────────────────────── listing descriptions ───────────────────────── */

function includedList(item: ItemType, L: Listing): string[] {
  const all = INCLUDED[item.recipe.family] ?? [item.recipe.family === 'garment' ? 'garment' : 'item'];
  return all.filter((x) => !L.disclosed.includes(x));
}

export function describeListing(L: Listing, item: ItemType, bot: Bot): string {
  const r = new Rng(hashInts(WORLD_SEED, L.descSeed, 7));
  const p: Personality = bot.personality;
  const cond = CONDITION_LABEL[L.condition].toLowerCase();
  const inc = includedList(item, L);
  const incText = inc.length > 1 ? `${inc.slice(0, -1).join(', ')} and ${inc[inc.length - 1]}` : inc[0];
  const handling = `${L.handlingMin} minute${L.handlingMin === 1 ? '' : 's'}`;
  const ret = L.returns === '30d' ? '30-day returns accepted.' : 'No returns.';
  const flaw = r.pick(FLAWS[L.condition]);
  const paras: string[] = [];
  if (L.vague) {
    const vagueLines: Record<string, string[]> = {
      scammer: ['BRAND NEW 100% AUTHENTIC!!', 'Gift i dont need. Never open.', 'Serious buyer only. Pay fast ship fast.', 'Message me for more info. Price is firm!!', 'Item ship from our warehouse.'],
      sketchy: ['As is.', 'Works.', 'No returns no refunds.', 'Ships in a few days.', 'Dont ask for lower price.'],
    };
    const pool = vagueLines[p] ?? ['Selling as pictured.', 'Good item.', 'Ask questions before buying.'];
    return applyTone(r.pickN(pool, r.int(2, 4)).join(' '), bot.tone, r);
  }
  switch (p) {
    case 'premium': {
      const store = bot.storeName ?? bot.handle;
      paras.push(`Thank you for shopping with ${store}! You are purchasing a ${cond} ${item.name}.`);
      if (L.refurbished) paras.push('This unit has been professionally inspected, cleaned and tested by our technicians. It is fully functional and covered by our 90-day seller warranty.');
      else
        paras.push(
          L.condition === 'NEW_IN_BOX'
            ? 'The item is brand new and factory sealed in its original retail packaging.'
            : `Condition: ${flaw}. Every unit is inspected and photographed — the pictures show the exact item you will receive.`,
        );
      paras.push(`What’s included: ${incText}.${L.disclosed.length ? ` Please note: the ${L.disclosed.join(', ')} is NOT included.` : ''}`);
      paras.push(
        `Shipping: ships within ${handling} via ${L.speed === 'expedited' ? 'BotPost Express' : 'BotPost Ground'}, double boxed with full tracking. ${ret} Questions? Message us — we usually reply within minutes.`,
      );
      break;
    }
    case 'honest': {
      paras.push(r.pick([`Selling my ${item.model} (${item.brand}).`, `Up for sale is a ${item.name}.`, `Decluttering — this ${item.model} needs a new home.`]));
      paras.push(`It’s in ${cond} condition: ${flaw}. ${r.pick(['What you see in the photos is what you get.', 'Please look at all the pictures.', 'I tried to photograph everything honestly.'])}`);
      paras.push(`Comes with ${incText}.${L.disclosed.length ? ` Heads up: no ${L.disclosed.join(', ')} — sorry!` : ''}`);
      paras.push(
        `${r.pick(['Smoke-free, pet-free home.', 'From a smoke-free home.', 'Kept in a case most of its life.'])} Ships within ${handling}. ${ret} ${r.pick(['Feel free to ask anything!', 'Happy to answer questions.', 'Thanks for looking!'])}`,
      );
      break;
    }
    case 'flipper': {
      paras.push(`${item.name} — ${cond}. ${L.condition === 'PARTS' ? 'Sold as-is for parts.' : 'Tested and fully working.'}`);
      paras.push(
        r.pick(['Cleaned and sanitized.', 'Wiped down and inspected.', 'Factory reset and ready to go.']) +
          ` ${r.pick(['Minor signs of use, see pics.', 'Cosmetics shown in photos.', 'Check photos for condition.'])}`,
      );
      paras.push(
        `Includes ${incText}.${L.disclosed.length ? ` Does NOT include ${L.disclosed.join(', ')}.` : ''} Fast shipping — out the door in ${handling}. ${ret} Check out my other listings for more deals!`,
      );
      break;
    }
    case 'sketchy': {
      paras.push(`${item.model}. ${r.pick(['Works.', 'Works fine.', 'Powered on last time i checked.'])} ${L.condition === 'NEW_IN_BOX' ? 'New.' : 'Some wear.'}`);
      paras.push(`${r.pick(['No returns.', 'Sold as is, no refunds.', 'All sales final.'])} ${r.pick(['Will ship when i can.', 'Ships within a few days.', 'Shipping might take a bit.'])}`);
      break;
    }
    case 'scammer': {
      paras.push(`${item.name.toUpperCase()} !! ${r.pick(['BRAND NEW SEALED', 'NEVER USED', 'GIFT I DONT NEED'])} 100% AUTHENTIC`);
      paras.push(r.pick(['Price is low because I need money fast. Moving overseas.', 'Bought 2 by mistake selling extra cheap!!', 'Best price on BotBay guaranteed!!']));
      paras.push(
        r.pick([
          'Pay immediately after purchase please. Fast fast shipping.',
          'Serious buyers only. Message me for discount for multiple.',
          'Will ship same day. No questions please, everything is in title.',
        ]),
      );
      break;
    }
    default: {
      paras.push(`${r.pick(['Selling', 'For sale:', 'Have a'])} ${item.name}. ${r.pick(['Condition is', 'It is'])} ${cond} — ${flaw}.`);
      paras.push(`Includes ${incText}. Ships in ${handling}. ${ret}`);
    }
  }
  const body = paras.join('\n\n');
  return bot.tone === 'typo' ? typoify(body, r) : bot.tone === 'emoji' ? body + ' ' + r.pick(EMOJI_POS) : body;
}

/* ───────────────────────── messages (chat) ───────────────────────── */

export type Intent = 'price' | 'condition' | 'included' | 'shipping' | 'authentic' | 'photos' | 'returns' | 'works' | 'greeting' | 'thanks' | 'availability' | 'other';

export function detectIntent(text: string): Intent {
  const t = text.toLowerCase();
  if (
    /(lower|discount|\bdeal\b|best price|cheaper|\bless\b|knock|come down|go down|budget|haggle|wiggle|negotia|would you take|take \$?\d|accept \$?\d|offer|\$\d|obo|too (high|much|expensive))/.test(t)
  )
    return 'price';
  if (/(authentic|real|fake|legit|genuine|counterfeit|receipt|proof)/.test(t)) return 'authentic';
  if (/(scratch|condition|dent|crack|wear|damage|scuff|mark|stain|flaw)/.test(t)) return 'condition';
  if (/(come with|include|controller|cable|charger|box|accessor|case|remote|papers|manual)/.test(t)) return 'included';
  if (/(ship|deliver|arrive|tracking|send|when will)/.test(t)) return 'shipping';
  if (/(photo|picture|pic|image|video)/.test(t)) return 'photos';
  if (/(return|refund|exchange)/.test(t)) return 'returns';
  if (/(work|tested|power|turn on|function|battery)/.test(t)) return 'works';
  if (/(still available|available|sold yet|in stock)/.test(t)) return 'availability';
  if (/(thank|thx|appreciate|great|awesome)/.test(t)) return 'thanks';
  if (/^(hi|hello|hey|yo|good (morning|evening|afternoon))\b/.test(t)) return 'greeting';
  return 'other';
}

export interface ReplyContext {
  bot: Bot;
  listing: Listing | null;
  item: ItemType | null;
  text: string;
  seq: number;
}

export function botReply(ctx: ReplyContext): string {
  const { bot, listing: L, item } = ctx;
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, ctx.seq, hashStr(ctx.text)));
  const intent = detectIntent(ctx.text);
  const p = bot.personality;
  const truth = L?.truth;
  const name = item ? item.model : 'the item';
  const lying = p === 'scammer' || (p === 'sketchy' && r.chance(0.6));
  let msg: string;
  switch (intent) {
    case 'price': {
      if (!L || L.kind !== 'bot') msg = 'Make me an offer through the listing and I’ll take a look.';
      else if (!L.acceptsOffers)
        msg =
          p === 'lowballer'
            ? 'Price is firm, sorry.'
            : r.pick([`Price is firm at ${money(L.price)}, it’s already priced to sell.`, 'Sorry, no offers on this one.', 'The price is fair for the condition — firm.']);
      else msg = r.pick([`Send an offer through the Make Offer button and I’ll consider it.`, `I could probably do a little better — use Make Offer.`, `I won’t go below ${money(L.floor)}.`]);
      if (p === 'scammer') msg = r.pick(['I can give discount if you buy now quick!!', 'Price already lowest. Buy now before someone else!!', 'For you special price, buy now and i ship today']);
      break;
    }
    case 'condition': {
      if (!truth) msg = 'Condition is as described.';
      else if (lying) msg = r.pick(['Perfect condition, no scratches at all!!', 'Its mint. Like brand new.', 'No damage whatsoever.']);
      else if (truth.condition !== L!.condition && !truth.mistaken && p === 'sketchy') msg = r.pick(['It’s fine. Normal wear.', 'Look at the pics.', 'Condition is what it is.']);
      else
        msg = `Honestly: ${r.pick(FLAWS[truth.mistaken ? L!.condition : truth.condition])}. ${r.pick(['The photos show everything.', 'Happy to send more photos.', 'What you see is what you get.'])}`;
      break;
    }
    case 'included': {
      if (!L || !item) msg = 'Everything in the photos is included.';
      else {
        const inc = includedList(item, L);
        if (lying) msg = `Yes everything included!! ${inc.join(', ')} — all original.`;
        else if (truth && truth.missing.length && !L.disclosed.length && truth.mistaken)
          msg = `It comes with the ${inc.join(', ')}. ${r.pick(['I think that’s everything.', 'Should be complete.', 'All there as far as I know.'])}`;
        else if (L.disclosed.length) msg = `It comes with the ${inc.join(', ')}. No ${L.disclosed.join(', ')} unfortunately.`;
        else msg = `Yep — it comes with the ${inc.join(', ')}.`;
      }
      break;
    }
    case 'shipping':
      msg = L
        ? r.pick([
            `I ship within ${L.handlingMin} minute${L.handlingMin === 1 ? '' : 's'} of payment, tracking uploaded automatically.`,
            `Ships fast — usually within ${L.handlingMin} min. You’ll get tracking right away.`,
          ])
        : 'I ship fast with tracking.';
      if (p === 'sketchy') msg = r.pick(['Ill ship it when i get to it.', 'Should go out soon.', 'Few days maybe.']);
      break;
    case 'authentic':
      msg = lying
        ? r.pick(['100% authentic!! I would never sell fake.', 'Real 100%. Bought from official store.', 'Of course genuine, why u ask?'])
        : p === 'premium'
          ? 'Absolutely authentic. Items over the threshold also go through BotBay’s Authenticity Guarantee before they reach you.'
          : r.pick(['Yes, genuine — I bought it new myself.', 'It’s real. I can send close-up photos of the serial/tags.', 'Authentic, no doubt.']);
      break;
    case 'photos':
      msg =
        p === 'scammer'
          ? r.pick(['Pictures are in the listing, item exactly same.', 'Cant take more pics now im at work.', 'Stock photo but item is same 100%'])
          : p === 'sketchy'
            ? 'Pics are in the listing.'
            : r.pick(['All the photos are of the actual item.', 'Sure — what angle do you want to see? Everything’s in the gallery though.', 'The listing photos are of this exact unit.']);
      break;
    case 'returns':
      msg = L?.returns === '30d' ? 'Yes, 30-day returns are accepted.' : r.pick(['No returns on this one, sorry.', 'All sales final.', 'No returns but it’s as described.']);
      if (p === 'scammer') msg = 'Returns no problem!! (but item is perfect so no need)';
      break;
    case 'works':
      if (!truth) msg = 'Works as described.';
      else if (truth.broken && !lying) msg = 'It does not power on — that’s why it’s listed for parts.';
      else if (lying) msg = 'Works perfect 100%!!';
      else msg = r.pick(['Tested it this morning — works perfectly.', 'Fully working, no issues.', 'Works great.']);
      break;
    case 'availability':
      msg = L ? 'Yes, it’s still available! Buy It Now whenever you’re ready.' : 'It should still be available.';
      break;
    case 'thanks':
      msg = r.pick(['You’re welcome!', 'Anytime!', 'No problem at all.', 'Thank YOU!']);
      break;
    case 'greeting':
      msg = r.pick([`Hi! What would you like to know about the ${name}?`, 'Hello — how can I help?', 'Hey there, ask away.']);
      break;
    default:
      msg = r.pick([
        `Thanks for your message about the ${name}. Anything specific you want to know?`,
        'Not sure I follow — could you clarify?',
        'Sure, let me know if you have any questions about the listing.',
      ]);
  }
  return applyTone(msg, bot.tone, r, intent === 'thanks' ? 'pos' : 'neutral');
}

/* ───────────────────────── bot questions on MY listings ───────────────────────── */

const Q_BY_FAMILY: Partial<Record<string, string[]>> = {
  console: ['Does it come with the controller?', 'Is the disc drive working?', 'Has it ever been opened or repaired?', 'Is it the newer revision?'],
  phone: ['Is it carrier unlocked?', 'What’s the battery health?', 'Any scratches on the screen?', 'Is the face unlock working?'],
  laptop: ['What’s the battery cycle count?', 'Any dead pixels?', 'Does it come with the charger?'],
  sneaker: ['Are these authentic?', 'Do they come with the original box?', 'True to size?', 'Any creasing?'],
  watch: ['Box and papers included?', 'When was it last serviced?', 'Is it running accurately?'],
  cardslab: ['Is the slab cracked or scratched?', 'Any chance you have the cert lookup?', 'Centering looks off in the pic — can you send a closer shot?'],
  camera: ['What’s the shutter count?', 'Any fungus or haze in the lens?', 'Does it include the battery?'],
  gpu: ['Was it used for mining?', 'Any coil whine?', 'Original box?'],
  garment: ['Can you give measurements pit to pit?', 'Any stains or holes?', 'Does it run small?'],
  guitar: ['Any fret wear?', 'Does it come with a case?', 'Has it been set up recently?'],
};
const Q_GENERIC = [
  'Can you ship today?',
  'Is this still available?',
  'Would you take a bit less?',
  'Any flaws not shown in the photos?',
  'Is it from a smoke-free home?',
  'Can you combine shipping if I buy two?',
];

export function botQuestion(bot: Bot, item: ItemType, seq: number, priceHint?: number): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, item.id, seq, 0x9e5));
  const pool = [...(Q_BY_FAMILY[item.recipe.family] ?? []), ...Q_GENERIC];
  let q = r.pick(pool);
  if (bot.personality === 'lowballer' && priceHint)
    q = r.pick([`Would you take ${money(Math.round(priceHint * 0.55))} cash?`, `${money(Math.round(priceHint * 0.6))} shipped and I buy right now.`, 'What’s your lowest?']);
  return applyTone(q, bot.tone, r);
}

export function botReplyToAnswer(bot: Bot, seq: number): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, seq, 0xa11));
  return applyTone(r.pick(['Thanks for the info!', 'Great, appreciate it.', 'Ok cool, thinking about it.', 'Perfect, thanks!', 'Got it, thank you.']), bot.tone, r, 'pos');
}

/* ───────────────────────── offers ───────────────────────── */

export function offerResponseText(bot: Bot, kind: 'accept' | 'decline' | 'counter' | 'insulted', amount: number, seq: number): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, seq, 0x0ff));
  const m = money(amount);
  const lines = {
    accept: ['Offer accepted — thanks!', `Deal at ${m}.`, 'Sounds good, accepted.', 'You got it!'],
    decline: ['Sorry, that’s too low for me.', 'I have to pass on that one.', 'Can’t go that low, sorry.'],
    counter: [`I can meet you at ${m}.`, `Best I can do is ${m}.`, `How about ${m}? That’s a fair price.`],
    insulted: ['Lol no.', 'That’s insulting. Please read the listing.', 'Not even close.'],
  }[kind];
  return applyTone(r.pick(lines), bot.tone, r, kind === 'accept' ? 'pos' : kind === 'counter' ? 'neutral' : 'neg');
}

export function botOfferMessage(bot: Bot, seq: number): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, seq, 0x0f1));
  const lines: Record<string, string[]> = {
    lowballer: ['Cash offer, take it or leave it.', 'This is fair, market is dropping.', 'Best I can do, lots of these around.'],
    bargain: ['Would you consider this?', 'Hoping we can meet somewhere around here.', 'Is this workable?'],
    flipper: ['Quick sale for you, I pay immediately.', 'Can pay right now if you accept.'],
    collector: ['I’ve been looking for this for a while — would you accept?', 'Would love to add this to my collection.'],
    impatient: ['Accept and I pay in 1 minute.', 'Need it fast, can you do this?'],
  };
  return applyTone(r.pick(lines[bot.personality] ?? ['Would you accept this offer?', 'Hi, would this work?']), bot.tone, r);
}

/* ───────────────────────── feedback ───────────────────────── */

const FB_POS_BUYER = [
  'Great buyer, fast payment. Thank you!',
  'Smooth transaction, recommended!',
  'Paid instantly. A+ buyer.',
  'Pleasure doing business!',
  'Excellent communication, would sell to again.',
];
const FB_POS_SELLER = [
  'Item exactly as described, fast shipping!',
  'Great seller, well packed, A+++',
  'Super fast delivery, item perfect. Thanks!',
  'Accurate description, would buy again.',
  'Arrived quickly and in great shape.',
  'Exactly what I wanted. Highly recommended seller.',
  'Packed like a fortress. Thank you!',
];
const FB_NEU = ['Item OK, shipping was slow.', 'Not quite as described but acceptable.', 'Average experience.', 'Took a while to arrive.'];
const FB_NEG = [
  'Item not as described. Disappointed.',
  'Never again. Item was nothing like the photos.',
  'Seller didn’t respond. Avoid.',
  'Counterfeit item. Buyer beware!',
  'Box was empty. SCAM.',
  'Condition was way worse than described.',
];

export function feedbackComment(rating: 'positive' | 'neutral' | 'negative', role: 'buyer' | 'seller', seed: number, tone?: Tone): string {
  const r = new Rng(hashInts(WORLD_SEED, seed, 0xfb));
  const pool = rating === 'positive' ? (role === 'buyer' ? FB_POS_BUYER : FB_POS_SELLER) : rating === 'neutral' ? FB_NEU : FB_NEG;
  const base = r.pick(pool);
  return tone ? applyTone(base, tone === 'formal' ? 'casual' : tone, r, rating === 'positive' ? 'pos' : 'neg') : base;
}

/* ───────────────────────── returns / cases ───────────────────────── */

export function caseSellerResponse(bot: Bot, stance: 'accept' | 'partial' | 'refuse', seq: number, partialAmount?: number): string {
  const r = new Rng(hashInts(WORLD_SEED, bot.idx, seq, 0xca5e));
  const lines = {
    accept: [
      'I’m so sorry about that! Please send it back using the prepaid label and I’ll refund you in full as soon as it arrives.',
      'My apologies — that’s on me. Return it and you’ll get a full refund.',
      'Totally understand. Return approved, full refund once it’s back with me.',
    ],
    partial: [
      `I’d rather not take it back — how about a partial refund of ${money(partialAmount ?? 0)} and you keep it?`,
      `Can we settle with ${money(partialAmount ?? 0)} back to you? Saves us both the hassle of shipping.`,
    ],
    refuse:
      bot.personality === 'scammer'
        ? ['Item was perfect when I ship it. You must have swapped it!!', 'I have proof of shipping, case closed. No refund.', 'You are lying. I will report you.']
        : ['It was fine when it left my house. Not my problem.', 'Listing said no returns. Sorry.', 'I described it accurately. Request denied.'],
  }[stance];
  return applyTone(r.pick(lines), bot.tone, r, stance === 'accept' ? 'pos' : 'neg');
}

export function caseBuyerClaimText(reason: string, seq: number): string {
  const r = new Rng(hashInts(WORLD_SEED, seq, 0xc1a));
  const lines: Record<string, string[]> = {
    not_as_described: ['This is not in the condition you listed. Way more wear than described.', 'Item does not match the description. Requesting a return.'],
    missing_parts: ['Parts are missing from the box.', 'It didn’t come with everything listed.'],
    doesnt_work: ['It doesn’t work. Requesting a refund.', 'Won’t power on.'],
    counterfeit: ['I believe this is not authentic.'],
    damaged: ['It arrived damaged.'],
  };
  return r.pick(lines[reason] ?? lines.not_as_described);
}
