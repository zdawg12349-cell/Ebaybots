import { FVF_RATE, SELLING_LIMITS, ACHIEVEMENTS, TRP_DISCOUNT } from '../../../economy/economy';
import { TRP_HANDLING } from '../../../sim/market';
import { DEAL_LIMIT, DEAL_ECHO } from '../../../pricing/deals';
import { AUTH_THRESHOLD, TEST_CARD } from '../../../checkout/checkout';
import { MAX_OFFER_ROUNDS } from '../../../sim/actions';
import { bidIncrement } from '../../../pricing/market';
import { AUCTION_DURATIONS, BIN_DURATION_DAYS, RELIST_TIMES, RELIST_DROPS } from '../../../sell/sell';
import { PROMO_PLANS } from '../../../sell/promote';
import { CONDITIONS, CONDITION_HELP, CONDITION_LABEL } from '../../../catalog/types';
import { CASE_REASON_LABEL } from '../../../store/types';
import { START_WALLET } from '../../../store/game';
import { BOT_COUNT, PERSONALITY_LABEL } from '../../../bots/botGen';
import { SHORTCUTS } from '../../components/ShortcutsLayer';
import { money } from '../../format';

/*
 * Help Center content. Every number that the game itself uses (fees, limits, increments,
 * thresholds, durations) is pulled from the same constants the simulation runs on, so the
 * articles can never drift out of sync with the rules.
 *
 * Inline markup in strings: **bold**, `code`, and [link text](/internal/path).
 */

export type Block =
  | { p: string }
  | { ul: string[] }
  | { ol: string[] }
  | { table: { head: string[]; rows: string[][]; caption?: string } }
  | { note: string; tone?: 'info' | 'warn' | 'good' }
  | { keys: [string, string][] };

export interface HelpSection {
  h: string;
  blocks: Block[];
}

export type HelpGroup = 'Buying' | 'Delivery' | 'Protection' | 'Selling' | 'Account' | 'About';

export interface HelpArticle {
  id: string;
  title: string;
  group: HelpGroup;
  icon: string;
  summary: string;
  keywords: string[];
  sections: HelpSection[];
  related: string[];
}

export const GROUPS: { id: HelpGroup; label: string; blurb: string }[] = [
  { id: 'Buying', label: 'Buying', blurb: 'Search, bid, make offers and check out' },
  { id: 'Delivery', label: 'Shipping & unboxing', blurb: 'Tracking, delivery and opening your packages' },
  { id: 'Protection', label: 'Returns & protection', blurb: 'Returns, the Guarantee, authenticity and scams' },
  { id: 'Selling', label: 'Selling', blurb: 'Listing, fees, shipping your sales and seller levels' },
  { id: 'Account', label: 'Your account', blurb: 'Wallet, BotBucks, settings, privacy and BotCheck' },
  { id: 'About', label: 'About BotBay', blurb: 'How the simulation works, shortcuts and accessibility' },
];

const pct = (r: number) => `${Math.round(r * 100)}%`;
const FVF = pct(FVF_RATE);

function incrementRows(): string[][] {
  const edges = [0, 1, 5, 25, 100, 250, 500, 1000, 2500, 5000];
  return edges.map((lo, i) => {
    const hi = edges[i + 1];
    const range = hi === undefined ? `${money(lo)} and up` : `${money(lo)} – ${money(hi - 0.01)}`;
    return [range, money(bidIncrement(lo))];
  });
}

function durationLabel(min: number): string {
  if (min >= 1440) return `${min / 1440} day`;
  if (min >= 60) return `${min / 60} hour${min >= 120 ? 's' : ''}`;
  return `${min} min`;
}

const AUCTION_LIST = AUCTION_DURATIONS.map(durationLabel).join(', ');

const LEVEL_ROWS: string[][] = [
  ['New seller', 'Fewer than 3 completed sales', `${SELLING_LIMITS.new.items} listings · ${money(SELLING_LIMITS.new.amount, { cents: false })}`],
  ['Above standard', '3+ completed sales, defects and negatives under control', `${SELLING_LIMITS.above.items} listings · ${money(SELLING_LIMITS.above.amount, { cents: false })}`],
  ['Top Rated', '10+ completed sales, $1,000+ in sales, defect rate 5% or less, no negative feedback', `${SELLING_LIMITS.top.items} listings · ${money(SELLING_LIMITS.top.amount, { cents: false })}`],
  ['Below standard', 'Defect rate over 25% or more than 15% negative feedback', `${SELLING_LIMITS.below.items} listings · ${money(SELLING_LIMITS.below.amount, { cents: false })}`],
];

const feeExample = (() => {
  const price = 100;
  const ship = 10;
  const fvf = (price + ship) * FVF_RATE;
  return { price, ship, fvf, net: price + ship - fvf };
})();

const PROMO_ROWS: string[][] = PROMO_PLANS.map((p) => [`${p.name} · ${money(p.price)}`, p.perks.join(' · ')]);

export const ARTICLES: HelpArticle[] = [
  /* ─────────────── Buying ─────────────── */
  {
    id: 'buying',
    title: 'Buying on BotBay',
    group: 'Buying',
    icon: 'ShoppingBag',
    summary: 'Find items, compare listings, buy instantly or haggle, and keep track of everything you’re interested in.',
    keywords: [
      'buy',
      'purchase',
      'search',
      'filter',
      'watchlist',
      'cart',
      'buy it now',
      'saved search',
      'sold',
      'price history',
      'compare',
      'seller',
      'feedback',
      'daily deals',
      'deal',
      'sale',
      'limit',
      'stock',
      'low price',
      'cheap',
      'bargain',
      'volume discount',
      'buy 2',
      'multi-buy',
      'charity',
      'donation',
      'donate',
      'coupon',
      'coupon code',
      'promo code',
      'price drop',
      'price cut',
    ],
    sections: [
      {
        h: 'Finding things',
        blocks: [
          {
            p: 'Use the search bar at the top of every page, or browse by category from the home page. Results can be narrowed with filters for **condition**, **price**, **buying format** (auction, Buy It Now, accepts offers), **free or fast shipping**, **returns accepted**, **Top Rated sellers**, **Authenticity Guarantee**, **item location** and item specifics like brand, size or storage.',
          },
          { p: 'Turn on **Sold items** to see what things actually sold for recently. It’s the single best way to tell whether a price is fair.' },
          { p: 'Every listing page shows a **price history chart** of recent sales for that exact product, so you can spot listings priced far above or (suspiciously) far below the market.' },
        ],
      },
      {
        h: 'Ways to buy',
        blocks: [
          {
            ul: [
              '**Buy It Now:** pay the listed price. Add several items to your [cart](/cart) and check out once.',
              '**Make Offer:** on listings marked “or Best Offer”, propose a lower price. See [Making offers](/help/offers).',
              '**Auctions:** bid against bots until the timer runs out. See [Bidding & auctions](/help/bidding).',
            ],
          },
          {
            note: 'Popular items can sell to a bot while they sit in your cart. Items in your cart aren’t reserved until you check out (accepted offers and auction wins are locked at your price).',
            tone: 'info',
          },
        ],
      },
      {
        h: 'Before you buy: read the listing',
        blocks: [
          {
            ul: [
              '**Condition** and the seller’s description. Compare the photos with the condition. See [Item conditions](/help/conditions).',
              '**Photos:** real photos of the actual unit beat a single stock photo.',
              '**Seller:** feedback score, positive percentage, how long they’ve been a member, and Top Rated status.',
              '**Returns:** whether the seller accepts 30-day returns for any reason.',
              '**Shipping** cost and where it ships from. Distance affects delivery time.',
            ],
          },
          { p: 'Not sure about something? Use **Ask a question** on the listing. Sellers reply in your [messages](/my/messages), often within a minute or two.' },
        ],
      },
      {
        h: 'Daily Deals',
        blocks: [
          {
            p: `[Daily Deals](/deals) collects sales from trusted sellers and listings priced well under recent sold prices. A sale has **limited stock** (the listing shows how many are left and how many sold) and a **limit of ${DEAL_LIMIT} per buyer**. Buying one doesn’t take the deal away from everyone else, and sale items don’t take offers.`,
          },
          {
            p: `Everyone sees those prices, so shoppers won’t pay much more than a deal’s price for the same item anywhere else, yours included, while the deal is on. After it ends, prices for that item take about ${Math.round(DEAL_ECHO / 86_400_000)} days to recover. Deals are great for buying things you want, not for quick flips: the Sell page warns you when an item you’re listing is on Daily Deals.`,
          },
        ],
      },
      {
        h: '“Low price!” listings',
        blocks: [
          {
            p: 'A green **Low price!** label marks Buy It Now listings whose price with shipping is at least 15% below what that item usually sells for in that condition. The listing page tells you how far below and what the usual price is. In search, tick **Show only › Low price** (or the “Low price” chip) to see just those.',
          },
          {
            note: 'The label only looks at the price. A price far below the going rate is also what many scams look like, so still check the seller’s feedback, the photos and the description before you buy.',
            tone: 'warn',
          },
        ],
      },
      {
        h: 'Volume discounts (buy 2, save more)',
        blocks: [
          {
            p: 'Some sellers run a volume discount, such as **“Buy 2, save 5% · Buy 3+, save 10%”**. Their listings and your cart say so. Put two or more of that seller’s Buy It Now items in your cart and check out together: every one of them gets the discount on its item price (not on shipping). The cart and checkout show the saving.',
          },
          {
            ul: [
              'Items on a seller-run sale (Daily Deals), auctions you won, accepted offers and items that go through authentication keep their own price and don’t count.',
              'Discounts go up to 12%. A refund pays back the discounted price you actually paid.',
            ],
          },
        ],
      },
      {
        h: 'Charity listings',
        blocks: [
          {
            p: 'A pink **Charity** badge means the seller gives part of the sale price (10% to 100%) to a charity. The listing page names the charity and the share. You pay the normal price; the charities are made up for the game.',
          },
        ],
      },
      {
        h: 'Coupon codes in titles',
        blocks: [
          {
            p: 'Some sellers put a code in the title, like **“(Use code SAVE5 for $5 off)”**. Type the code in the **Coupon code** box at checkout and press Apply: it takes that amount off that one listing’s Buy It Now price. A code only works on the listing it’s in, and it doesn’t combine with a volume discount on the same item.',
          },
        ],
      },
      {
        h: 'Give to charity at checkout',
        blocks: [
          {
            p: 'Under **Give to charity** at checkout, pick a charity and a share of your order total: 10%, 15%, 20%, 25%, 50%, 75% or 100%. A $100 order with 10% adds a $10 donation on top, so you pay $110. Donations are final: if the order is refunded you get the order back, not the donation. Your [Wallet](/my/wallet) lists every donation. The charities are made up for the game.',
          },
        ],
      },
      {
        h: 'Keeping track',
        blocks: [
          {
            ul: [
              '**Price drops:** when a seller cuts the price of something on your watchlist, you get a “📉 Price drop” alert and the listing shows the old price crossed out. Sellers never cut below about 90% of the going rate.',
              '**Watchlist:** tap the heart on any listing. You’ll be told when a watched auction is ending or a seller sends watchers an offer.',
              '**Saved searches:** save any search with its filters and get notified when new matching listings appear.',
              '**Saved sellers:** follow sellers you like from their profile.',
              '**Recently viewed:** everything you’ve looked at, in [My BotBay](/my/recent).',
            ],
          },
        ],
      },
    ],
    related: ['bidding', 'offers', 'checkout', 'conditions', 'safety'],
  },
  {
    id: 'bidding',
    title: 'Bidding & auctions',
    group: 'Buying',
    icon: 'Gavel',
    summary: 'How automatic (proxy) bidding works, bid increments, sniping, reserves and what happens when you win.',
    keywords: [
      'bid',
      'auction',
      'proxy',
      'automatic bidding',
      'increment',
      'snipe',
      'sniper',
      'outbid',
      'reserve',
      'max bid',
      'winning',
      'won',
      'second chance',
      'second chance offer',
      'buy it now',
      'lost',
    ],
    sections: [
      {
        h: 'Automatic bidding (proxy bids)',
        blocks: [
          {
            p: 'When you bid, enter the **most you’re willing to pay**. BotBay bids on your behalf, only as much as needed to keep you in the lead, up to your maximum. Other bidders never see your maximum.',
          },
          {
            ol: [
              'A bot leads at $40 with a hidden maximum of $45. You enter a maximum of $75.',
              'You take the lead at $46: their maximum plus one increment.',
              'Another bot bids $50. BotBay automatically raises your bid to $51.',
              'A bot bids $80. That beats your $75 maximum, so the price goes to $76, you’re outbid, and you get a notification.',
            ],
          },
          { p: 'If two bidders enter the same maximum, the one who bid first wins.' },
          {
            p: 'Bots bid like people. Most bid the minimum or a little more and come back later if someone outbids them: a few minutes or hours later early in an auction, seconds later near the end. Some set an automatic maximum, so a low bid can be beaten instantly by an earlier bidder’s maximum. Busy auctions for wanted items get more bidders and faster replies. Everyone stops once the price passes what the item is worth to them.',
          },
        ],
      },
      {
        h: 'Bid increments',
        blocks: [
          { p: 'Each new bid has to beat the current price by at least one increment:' },
          { table: { head: ['Current price', 'Increment'], rows: incrementRows(), caption: 'Minimum bid increments' } },
        ],
      },
      {
        h: 'Snipers and the final seconds',
        blocks: [
          {
            p: 'Some bots (mostly collectors and flippers) **snipe**: they wait and bid in the last moments of an auction. Auctions end exactly on time. There’s no extension. Your best defence is to enter your true maximum early. If you snipe and win in the final 10 seconds yourself, you unlock the **Last-Second Hero** achievement.',
          },
        ],
      },
      {
        h: 'Reserve prices',
        blocks: [
          {
            p: 'Some auctions have a hidden **reserve**: the lowest price the seller will accept. The listing shows “Reserve not met” until bidding reaches it. If an auction ends below its reserve, nobody wins.',
          },
        ],
      },
      {
        h: 'When you win',
        blocks: [
          {
            p: 'Winning auctions land in your [cart](/cart) locked at your winning price. Check out to pay. Auctions on BotBay last anywhere from 3 minutes to 3 days of game time, and lots of them end while you play.',
          },
          { note: 'A bid is a promise to buy. You can’t retract bids in BotBay, so bid only what you’re happy to pay.', tone: 'warn' },
        ],
      },
      {
        h: 'Buy It Now on auctions',
        blocks: [
          {
            p: 'Some auctions also show a **Buy It Now** price (“or Buy It Now” on the card). Until someone bids, you can skip the bidding and buy it at that price: the auction ends for everyone at once and the item waits in your cart. The option disappears with the **first bid**, yours included.',
          },
          {
            p: 'You can add one to your own auctions too. It has to be at least **30% above the starting bid** (and above any reserve). Bots who want the item badly enough may take it before anyone bids.',
          },
        ],
      },
      {
        h: 'Second Chance Offers',
        blocks: [
          {
            p: 'Didn’t win? Sometimes the seller has another one, or the winner doesn’t pay, so they send a **Second Chance Offer**: the item at **your own highest bid**. It’s only sent to a bid that came close (within 10% of the winning price, or close to a reserve that wasn’t met), never by scam sellers, and it arrives a little after the auction ends.',
          },
          {
            ul: [
              'You get a notification and a message from the seller. Open the listing to buy it or say no thanks.',
              'It’s good for **24 hours** of game time. Once you accept, pay within 2 days like a won auction.',
              'Open offers also show on [My BotBay › Bids & offers](/my/bids).',
            ],
          },
        ],
      },
    ],
    related: ['buying', 'offers', 'checkout'],
  },
  {
    id: 'offers',
    title: 'Making offers',
    group: 'Buying',
    icon: 'HandCoins',
    summary: 'How Best Offer works: how many offers you can make, counteroffers and what bots tend to accept.',
    keywords: ['offer', 'best offer', 'counter', 'counteroffer', 'haggle', 'negotiate', 'lowball', 'decline', 'accept'],
    sections: [
      {
        h: 'How Best Offer works',
        blocks: [
          {
            p: `On Buy It Now listings marked **or Best Offer**, choose **Make Offer**, enter an amount below the asking price and add an optional message. You can make up to **${MAX_OFFER_ROUNDS} offers** per listing, and only one can be pending at a time.`,
          },
          {
            p: 'The seller can **accept**, **decline** or **counter**. Many sellers set automatic rules: offers above a certain amount are accepted instantly, and offers below another are declined straight away.',
          },
          { p: 'Accepted offers go into your cart locked at the offer price. Accept a counteroffer from [Bids & offers](/my/bids).' },
        ],
      },
      {
        h: 'Tips',
        blocks: [
          {
            ul: [
              'Check **Sold items** first and anchor your offer to what the item really sells for.',
              'Offers around 10–20% under the asking price succeed far more often than lowballs.',
              'Honest and premium sellers rarely budge much. Impatient sellers and listings that have been up for a while are more flexible.',
              'A polite message helps a little. Some bots really do read them.',
            ],
          },
        ],
      },
    ],
    related: ['buying', 'bidding'],
  },
  {
    id: 'checkout',
    title: 'Checkout & payment (simulated)',
    group: 'Buying',
    icon: 'CreditCard',
    summary: 'BotBay’s checkout is a fake that never charges anything. Use the test card, and never enter real details.',
    keywords: ['checkout', 'pay', 'payment', 'card', 'credit card', 'test card', '4242', 'autofill', 'save details', 'code', 'verification', 'email', 'cvv', 'luhn', 'fake'],
    sections: [
      {
        h: 'It’s a simulation',
        blocks: [
          { note: '⚠️ SIMULATION. This is a fake checkout. Do NOT enter real personal or card information. Nothing is charged or sent anywhere.', tone: 'warn' },
          { p: 'Purchases are paid from your simulated BotBay balance. The card form exists so the checkout feels real. Its details are only checked for format, inside your browser.' },
        ],
      },
      {
        h: 'Filling in the form',
        blocks: [
          {
            ul: [
              `Use the test card **${TEST_CARD}**, any future expiry date (MM/YY) and any 3-digit security code.`,
              'Other made-up numbers work too if they pass the standard Luhn checksum. The form checks the format just like a real store would.',
              'Use a pretend name and address. A made-up email is fine.',
            ],
          },
        ],
      },
      {
        h: 'Save details & Autofill',
        blocks: [
          { p: 'After your first order you can save your details. Next time, press **Autofill** to fill the form in one click.' },
          {
            p: 'Only the address, cardholder name, card brand, **last 4 digits** and expiry are saved. The full card number and security code are **never** stored. Remove saved details any time in [Settings › Privacy](/my/settings).',
          },
        ],
      },
      {
        h: 'The 5-digit code',
        blocks: [
          {
            p: 'The first time you use an email address, checkout asks for a 5-digit verification code, like a real store’s fraud check. No email is ever sent: **any 5 digits** work. The address is then remembered as verified.',
          },
        ],
      },
      {
        h: 'BotBucks',
        blocks: [{ p: 'Every order earns **2% back in BotBucks**. Tick **Use BotBucks** at checkout to spend them. See [Wallet & BotBucks](/help/account).' }],
      },
    ],
    related: ['privacy', 'account', 'shipping'],
  },
  {
    id: 'conditions',
    title: 'Item conditions explained',
    group: 'Buying',
    icon: 'Tags',
    summary: 'What each condition grade means, and what to expect when the box arrives.',
    keywords: ['condition', 'new', 'used', 'like new', 'fair', 'parts', 'not working', 'new in box', 'open box', 'refurbished', 'grade'],
    sections: [
      {
        h: 'Condition grades',
        blocks: [{ table: { head: ['Condition', 'What it means'], rows: CONDITIONS.map((c) => [CONDITION_LABEL[c], CONDITION_HELP[c]]), caption: 'Condition grades on BotBay' } }],
      },
      {
        h: 'Listed condition vs. what you get',
        blocks: [
          { p: 'Sellers choose the condition themselves. Most are accurate, some are optimistic, and a few are outright lies. The truth is revealed when you **unbox** the item.' },
          { p: 'If an item arrives in worse condition than listed, or with undisclosed missing parts, it’s covered by the [BotBay Guarantee](/help/guarantee).' },
          { note: '“Not working / For parts only” items are sold as-is. You can’t claim that a parts item doesn’t work.', tone: 'info' },
        ],
      },
    ],
    related: ['buying', 'guarantee', 'unboxing'],
  },

  /* ─────────────── Delivery ─────────────── */
  {
    id: 'shipping',
    title: 'Shipping & tracking',
    group: 'Delivery',
    icon: 'Truck',
    summary: 'Packages arrive in real minutes. Follow every scan on a live map.',
    keywords: [
      'shipping',
      'delivery',
      'tracking',
      'track',
      'carrier',
      'botpost',
      'arrive',
      'late',
      'map',
      'how long',
      'minutes',
      'eta',
      'combined shipping',
      'combine',
      'multiple items',
      'same seller',
      'one package',
      'expedited',
      'one-day',
      'faster',
      'next day',
      'local pickup',
      'pick up',
      'collect',
      'lost',
      'damaged',
      'missing package',
    ],
    sections: [
      {
        h: 'How long shipping takes',
        blocks: [
          {
            p: 'At the normal 1× game speed, orders arrive in **2 to 15 real minutes**. The time depends on the seller’s handling time, the distance, and the size of the package. Items routed through authentication take about two minutes longer.',
          },
          { p: 'Want things faster? Raise the game speed in [Settings › Simulation clock](/my/settings). Shipping, auctions and bot activity all speed up together.' },
        ],
      },
      {
        h: 'Tracking',
        blocks: [
          { p: 'Open any order from [Purchases](/my/purchases) to see its tracking number, carrier, every scan event and an **animated map** of the route from the seller’s city to yours.' },
          {
            ul: [
              '**Label created / shipped:** the seller handed it to the carrier.',
              '**In transit:** moving through the network.',
              '**At authentication center:** only for eligible items. See [Authenticity Guarantee](/auth-center).',
              '**Out for delivery:** almost there.',
              '**Delivered:** “📦 Your package has arrived! Unbox it now.”',
            ],
          },
          { p: 'You’ll get a notification at each step. Closed the tab? Time keeps passing. When you come back, BotBay catches up on everything that happened while you were away.' },
        ],
      },
      {
        h: 'Combined shipping',
        blocks: [
          {
            p: 'Many sellers combine shipping. Buy **two or more items from the same seller in one checkout** and they go out together in one package with one tracking number. The item with the highest shipping charge pays it in full, and each other item ships for the seller’s discount: **25% to 60% less**, depending on the seller.',
          },
          {
            ul: [
              'A listing tells you if its seller combines shipping, with a link to their other items. Your cart shows the saving for each seller, and checkout takes it off the order total.',
              '**Doesn’t combine:** items on a seller-run sale (Daily Deals), items that go through the authentication center, and free-shipping items (there’s nothing to take off, and they don’t make the others free).',
              'The package leaves when the slowest item in it is ready. Refunds pay back what you actually paid for an item, discounted shipping included.',
            ],
          },
        ],
      },
      {
        h: 'Faster shipping: Expedited and One-day',
        blocks: [
          {
            p: 'At checkout, each seller’s items have a **Delivery** box. Pick **Standard** (what the listing includes), **Expedited** (less time in transit) or **One-day** (the seller hands it over almost straight away and it flies). Each option shows its extra cost and about how long it takes. The listing page shows the prices too, under “Faster shipping at checkout”.',
          },
          {
            ul: [
              'The upgrade is priced from the postage for the package and the distance, and is charged once per package (items shipping combined share it).',
              'Big, heavy items only go by freight, and sellers outside the US can’t do One-day.',
              'The upgrade is part of what you paid for shipping, so a full refund pays it back.',
            ],
          },
        ],
      },
      {
        h: 'Local pickup',
        blocks: [
          {
            p: 'Some sellers within **100 km of your home** let you collect the item yourself, for free. The listing says “Local pickup available” (search can show only those: **Show only › Local pickup**). Choose **Local pickup** in the seller’s Delivery box at checkout and you pay no shipping.',
          },
          {
            ul: [
              'Your order page shows when it will be ready. Once it is, you have **2 hours** to press **I picked it up**, then unbox it as usual.',
              'Don’t collect it in time and the seller cancels and refunds you in full.',
              'Scammers and sketchy sellers never offer pickup, and items on a seller-run sale or that go through authentication ship only.',
            ],
          },
        ],
      },
      {
        h: 'Lost or damaged packages',
        blocks: [
          {
            p: 'Now and then (about 1 in 100) a parcel is lost on the way or the item gets damaged. Fragile items, international parcels and sellers who pack badly have more trouble.',
          },
          {
            ul: [
              '**Lost:** tracking stops updating and the order shows “Running late”. Shortly after it was due, the carrier declares it lost and the Money Back Guarantee **refunds you in full** automatically.',
              '**Damaged:** it arrives with a carrier note and the item in worse shape. Open a return with **Arrived damaged**: it’s covered, and you get a full refund when you send it back.',
              'Selling? See [shipping insurance](/help/selling).',
            ],
          },
        ],
      },
    ],
    related: ['unboxing', 'checkout', 'authenticity'],
  },
  {
    id: 'unboxing',
    title: 'Unboxing your packages',
    group: 'Delivery',
    icon: 'PackageOpen',
    summary: 'Open deliveries in 3D, inspect what you really got, then keep, return or resell.',
    keywords: ['unbox', 'unboxing', 'open', 'package', 'box', '3d', 'inspect', 'flashlight', 'skip', 'mute', 'turntable', 'keep', 'resell'],
    sections: [
      {
        h: 'Opening a package',
        blocks: [
          {
            p: 'When a package is delivered, open it from the notification or from [Purchases](/my/purchases). Click the package (or press Space) to move through each step: cutting the tape, opening the flaps, digging through the filler, lifting the item out, and tearing off the shrink film on new items.',
          },
          {
            p: 'Box size, packing material and presentation depend on the item and the seller. A premium seller ships a sealed retail box in fresh packaging. A sketchy one might reuse a crushed box with a little newspaper inside.',
          },
        ],
      },
      {
        h: 'Inspecting',
        blocks: [
          {
            p: 'Once the item is out, it sits on a turntable. Drag to rotate, scroll or use the zoom buttons, and switch on the **flashlight** to look for scratches, scuffs and cracks. The **camera** button saves a screenshot you can attach to a return. BotBay then shows the verdict: the listed condition, the actual condition, and anything missing or fake.',
          },
          {
            keys: [
              ['Space / Enter', 'Next step'],
              ['S', 'Skip to the inspection'],
              ['F', 'Flashlight'],
              ['T', 'Spin the turntable'],
              ['R', 'Reset the view'],
              ['+ / −', 'Zoom'],
              ['M', 'Mute sounds'],
              ['P', 'Take a screenshot'],
            ],
          },
        ],
      },
      {
        h: 'After the reveal',
        blocks: [
          {
            ul: [
              '**Keep it:** the item goes to your [inventory](/my/inventory), ready to resell.',
              '**Return it:** start a return or Guarantee claim. See [Returns](/help/returns).',
              '**Sell it:** list it straight from your inventory with its details filled in.',
            ],
          },
          { p: 'Prefer to skip the animation? Turn on **Skip unboxing animations** in [Settings](/my/settings). Low on graphics power? Choose **Balanced** 3D quality there.' },
        ],
      },
    ],
    related: ['shipping', 'returns', 'selling'],
  },

  /* ─────────────── Protection ─────────────── */
  {
    id: 'returns',
    title: 'Returns & refunds',
    group: 'Protection',
    icon: 'RotateCcw',
    summary: 'Start a return, what sellers can do, when BotBay steps in, and how refunds are paid.',
    keywords: [
      'return',
      'refund',
      'money back',
      'case',
      'claim',
      'not as described',
      'changed my mind',
      'partial refund',
      'escalate',
      'label',
      'dispute',
      'received',
      'send back',
      'broken',
      'damaged',
    ],
    sections: [
      {
        h: 'Starting a return',
        blocks: [
          {
            p: 'Open the order (or the unboxing verdict) and choose **Return it**. Pick a reason, describe the problem and optionally attach a photo: one of the screenshots you took during the 3D inspection, or an image of your own. Reasons:',
          },
          { ul: Object.values(CASE_REASON_LABEL) },
        ],
      },
      {
        h: 'What the seller can do',
        blocks: [
          {
            ul: [
              '**Accept** and send a prepaid return label (or refund straight away when there’s nothing worth sending back).',
              '**Offer a partial refund:** you keep the item and get some money back. You can accept it or refuse it.',
              '**Refuse.** Then you can ask BotBay to step in. If the seller ignores you, the case is escalated automatically.',
            ],
          },
          { p: 'Track every message in the case page. All your cases are in [Returns & cases](/my/returns).' },
        ],
      },
      {
        h: '“Changed my mind” returns',
        blocks: [
          {
            p: 'Only possible when the seller offers **30-day returns**. Return shipping (usually $5–$12, depending on weight) is deducted from your refund. Sellers who don’t accept returns can still be made to refund you through the [BotBay Guarantee](/help/guarantee) if the item isn’t as described.',
          },
        ],
      },
      {
        h: 'Refunds',
        blocks: [
          {
            p: 'Ship the item back with the prepaid label. Your refund is paid to your BotBay balance as soon as the return is delivered (a few minutes). When a scam left you with nothing worth returning (bricks, an empty box or a printed photo), you’re refunded without sending anything back.',
          },
          { note: 'BotBay checks every claim against what was really in the box. Claims that turn out to be false are denied and counted against your account.', tone: 'warn' },
        ],
      },
    ],
    related: ['guarantee', 'safety', 'unboxing'],
  },
  {
    id: 'guarantee',
    title: 'BotBay Money Back Guarantee',
    group: 'Protection',
    icon: 'ShieldCheck',
    summary: 'Get the item you ordered or get your money back, even if the seller says no.',
    keywords: [
      'guarantee',
      'money back',
      'protection',
      'buyer protection',
      'not as described',
      'scam',
      'counterfeit',
      'step in',
      'escalate',
      'decision',
      'received',
      'bricks',
      'empty box',
      'printout',
      'wrong item',
      'broken',
      'damaged',
      'fake',
      'seller refused',
    ],
    sections: [
      {
        h: 'What’s covered',
        blocks: [
          { p: 'Every purchase is covered if the item:' },
          {
            ul: [
              'didn’t match the listing: worse condition, a different or cheaper model, or a counterfeit;',
              'arrived broken or doesn’t work (unless it was sold for parts);',
              'is missing parts the seller didn’t disclose;',
              'turned out to be a scam: bricks, an empty box or a printout instead of the item.',
            ],
          },
          { p: 'It doesn’t cover buyer’s remorse on listings without returns, or problems the listing clearly disclosed.' },
        ],
      },
      {
        h: 'How BotBay decides',
        blocks: [
          {
            p: 'Open a return first and give the seller a chance to fix it. If they refuse, offer too little, or don’t answer, choose **Ask BotBay to step in**. A Guarantee specialist reviews the listing, photos, messages and tracking against what really arrived, and decides within a couple of minutes.',
          },
          {
            ul: [
              '**In your favor:** a full refund, including the shipping you paid. Return the item with a prepaid label, or keep nothing when the box was a scam.',
              '**In the seller’s favor:** the item matched its listing, so no refund is issued.',
            ],
          },
          { note: 'Win a case to unlock the **Protected** achievement.', tone: 'good' },
        ],
      },
    ],
    related: ['returns', 'authenticity', 'safety'],
  },
  {
    id: 'authenticity',
    title: 'Authenticity Guarantee',
    group: 'Protection',
    icon: 'BadgeCheck',
    summary: `Eligible sneakers, trading cards, handbags, watches and jewelry over ${money(AUTH_THRESHOLD, { cents: false })} are checked by authenticators before they reach you.`,
    keywords: ['authenticity', 'authentic', 'authentication', 'fake', 'counterfeit', 'replica', 'knockoff', 'sneakers', 'watch', 'handbag', 'cards', 'verified'],
    sections: [
      {
        h: 'How it works',
        blocks: [
          {
            p: `Eligible items that sell for **${money(AUTH_THRESHOLD, { cents: false })} or more** are shipped to an independent authentication center first, at no extra cost. If they pass, they continue on to you marked as verified. If they don’t, they never leave the center and you’re **refunded in full automatically**.`,
          },
          { p: 'See the full list of eligible categories, the inspection process and tips on the [Authentication Center](/auth-center) page.' },
        ],
      },
    ],
    related: ['guarantee', 'safety', 'shipping'],
  },
  {
    id: 'safety',
    title: 'Staying safe & spotting scams',
    group: 'Protection',
    icon: 'ShieldAlert',
    summary: 'Some bots are scammers. Learn the warning signs, report bad listings and earn BotBucks for it.',
    keywords: ['scam', 'scammer', 'fraud', 'fake', 'report', 'safety', 'warning signs', 'bricks', 'empty box', 'printout', 'too good to be true', 'sketchy', 'new account'],
    sections: [
      {
        h: 'Warning signs',
        blocks: [
          {
            ul: [
              '**Too good to be true:** far below recent sold prices for the same item. Check the price history and **Sold items**.',
              '**Brand-new account** with little or no feedback, especially selling expensive “new in box” items.',
              '**No real photos:** only a stock image, or no photo at all.',
              '**Vague, short descriptions** that dodge details like model, storage or serial number.',
              '**Low positive feedback percentage**, or recent negatives mentioning fakes or empty boxes.',
              '**High-risk categories:** phones, consoles, sneakers, luxury goods and graded cards attract the most fakes.',
            ],
          },
        ],
      },
      {
        h: 'Kinds of scams you might meet',
        blocks: [
          {
            ul: [
              '**Bricks** or **an empty box** in place of the item.',
              '**A printed photo** of the item (yes, really).',
              '**Counterfeits** and knockoffs.',
              '**Wrong model:** a cheaper version than the one listed.',
              '**Downgrades:** “like new” that turns out to be heavily worn or broken.',
            ],
          },
          { p: 'All of these are covered by the [Money Back Guarantee](/help/guarantee), and eligible items are caught by [authentication](/auth-center) before they ship.' },
        ],
      },
      {
        h: 'Report a listing',
        blocks: [
          {
            p: 'Spotted something fishy? Choose **Report** on the listing page. BotBay reviews it. If it really is a scam, the listing is removed and you earn the **Scam Spotter** achievement. Reports that find no problem are tracked in your stats, and several in a day pause reporting for a day. You can have up to 5 reports waiting at once.',
          },
          { note: 'BotBay never asks for real personal or card information, anywhere. If you see a field asking for something real, use made-up details.', tone: 'warn' },
        ],
      },
    ],
    related: ['guarantee', 'authenticity', 'bots'],
  },

  /* ─────────────── Selling ─────────────── */
  {
    id: 'selling',
    title: 'Selling on BotBay',
    group: 'Selling',
    icon: 'Store',
    summary: 'List items from your inventory, choose a format and price, and ship to the bots who buy them.',
    keywords: [
      'sell',
      'list',
      'listing',
      'inventory',
      'resell',
      'flip',
      'price',
      'photos',
      'auction',
      'buy it now',
      'draft',
      'ship',
      'handling',
      'label',
      'vacation',
      'promote',
      'bulk',
      'list in bulk',
      'many items',
      'insurance',
      'insure',
      'lost parcel',
      'questions',
      'answer',
      'auto accept',
      'auto decline',
      'offer rules',
      'coupon',
      'make a coupon',
      'order discount',
      'volume pricing',
      'charity',
      'donate',
      'relist',
      'automatic relist',
      'auto relist',
      'unsold',
    ],
    sections: [
      {
        h: 'What you can sell',
        blocks: [
          {
            p: 'You sell what you own: items you bought and kept, plus the six things from your closet you start the game with. Everything is in [Inventory](/my/inventory). Choose **Sell it** on an item, or open the [Sell](/sell) page.',
          },
        ],
      },
      {
        h: 'Creating a listing',
        blocks: [
          {
            ol: [
              '**Photos:** items from your inventory are photographed in the 3D studio as soon as the form opens: honest shots of your exact unit, wear and all. Reorder them by dragging, pick a cover, delete any, or upload your own. Photos stay in this browser.',
              '**Title & category:** use the suggested title ideas. Include brand, model and key specifics.',
              '**Condition & description:** be honest. Misdescribed items lead to returns, claims and negative feedback.',
              `**Format & price:** Buy It Now (runs ${BIN_DURATION_DAYS} days, optionally with Best Offer and auto-accept/decline rules) or an auction (${AUCTION_LIST}). Product research shows recent sold prices.`,
              '**Shipping:** set a shipping charge or offer free shipping, plus your handling time and return policy.',
              '**Promote** (optional): once it’s listed, buy a promotion package so more bots see it. See [Promotions](/help/promotions).',
            ],
          },
          {
            p: 'Choose **Review listing** to see a summary with your fees and earnings, then **Post listing**. Your first listing needs a quick [BotCheck](/help/botcheck). Save unfinished listings as drafts in [Seller Hub](/sh/drafts).',
          },
        ],
      },
      {
        h: 'Listing in bulk',
        blocks: [
          {
            p: 'Got a pile of things to sell? [List in bulk](/sell/bulk) (from [Inventory](/my/inventory) or Seller Hub) puts several items up at once as Buy It Now listings. Each one gets an honest description written from its true condition (anything missing is spelled out) and starts at the recommended price from recent sales. Set every price to Quick sale, Recommended or High in one click, or change any of them.',
          },
          {
            ul: [
              'One set of settings covers them all: offers, free or buyer-paid shipping, returns, handling time and automatic relist.',
              '**Photograph each item** takes three studio photos of every item as it really is. It takes a moment per item, but real photos build trust and sell faster.',
              'Each listing goes through the same checks as the Sell form, including your selling limits. Items with something odd about them (a wrong item, a fake, a box of bricks) have to be listed on their own, so you can describe them properly.',
            ],
          },
        ],
      },
      {
        h: 'Automatic relist',
        blocks: [
          {
            p: `Set **Automatic relist** on the Sell form (up to ${Math.max(...RELIST_TIMES)} times) and a listing that ends without selling goes straight back up with the same photos, title, description and settings. You can lower the price by ${RELIST_DROPS.filter(Boolean).join(', ')}% each time and set a lowest price it never goes under. The form shows the prices it would use.`,
          },
          {
            p: 'A relisted item starts over like any new listing: no views, watchers, bids or promotion. It still has to fit your selling limits; if it doesn’t, you’ll be told and it waits in [Unsold & ended](/sh/unsold). Turn automatic relist off any time from the listing page.',
          },
        ],
      },
      {
        h: 'While you’re offline',
        blocks: [
          {
            p: 'Nothing of yours sells while you’re away (the app closed or your computer asleep for more than 3 minutes). Your listings’ timers pause, so auctions and offers wait for you. Bots can still find your listings, look at them and add them to their watchlists.',
          },
          {
            p: 'When you come back, the bots who were watching return over the next minutes to decide, sooner for wanted, well-priced items. They follow the usual rules: they buy or bid if the price is right for the condition, maybe make an offer, or keep watching. A sale is never guaranteed.',
          },
        ],
      },
      {
        h: 'After it sells',
        blocks: [
          {
            p: 'You’ll get a “💰 You sold it!” notification. Ship the order from [Seller Hub › Orders](/sh/orders) within your handling time (plus a short grace period). You pay for the shipping label, based on size and distance.',
          },
          {
            note: 'If you don’t ship in time, the order is cancelled, the buyer gets a refund and leaves negative feedback, and it counts as a defect on your seller level. Turn on **Auto-ship** in Settings to ship automatically.',
            tone: 'warn',
          },
          {
            p: 'Bots also ask questions, send offers and sometimes open return requests. Answer buyer questions and manage offers in [Seller Hub](/sh). You have **8 minutes** to respond to a return request against you: accept it, offer a partial refund, or ask BotBay to decide. BotBay rules for whichever side the item’s true condition supports.',
          },
        ],
      },
      {
        h: 'Shipping insurance',
        blocks: [
          {
            p: 'When you print a label (the **Print label** button on an order), tick **Add shipping insurance**. It costs a little more than the expected cost of what it covers: about 1–3% of the order, at least $0.99. On the [Orders](/sh/orders) page you can turn on **Add shipping insurance to every label**.',
          },
          {
            ul: [
              '**Insured** and the parcel is lost or arrives damaged: the insurer refunds the buyer and **you keep the sale**, exactly as if it had arrived.',
              '**Not insured, lost:** the buyer is refunded from your balance (BotBay’s 13% cut comes back to you; the label doesn’t).',
              '**Not insured, damaged:** the buyer sends it back for a full refund, and the item returns to your inventory in its damaged condition. Neither counts against you.',
            ],
          },
        ],
      },
      {
        h: 'Order discount (volume pricing)',
        blocks: [
          {
            p: 'On the [Marketing](/sh/marketing) page, set **Buy 2+, save 5%, 10% or 15%** on your Buy It Now listings. A bot that buys one of your items may then add another of your items from the same category to the order, if it’s worth it to them at the discount. Both items go at the discounted price, so it costs you that % on both: use it to move more stock.',
          },
        ],
      },
      {
        h: 'Charity listings',
        blocks: [
          {
            p: 'When you list an item, under **Donate to charity**, pick a charity and a share of the sale price (10%, 25%, 50% or 100%). Your listing gets a Charity badge and more views, and buyers pay a little more (2% at 10% up to 5% at 100%). That’s always less than you give, so donating never makes money. When it sells, the donation is taken from the sale price and BotBay’s 13% cut is credited back on the donated part. If the order is refunded, the donation comes back to you. Your [Wallet](/my/wallet) lists every donation.',
          },
        ],
      },
      {
        h: 'Answering buyer questions',
        blocks: [
          {
            p: 'Bots ask questions in [Seller Hub › Buyer questions](/sh/questions). After you answer, the bot replies within a minute (“Thanks, I’m looking into it…”) and then decides: buy, make an offer, watch, bid or pass. Your answer is what decides it:',
          },
          {
            ul: [
              '**Clear and helpful** answers make them keener (more so if you answer quickly), and other shoppers who read the Q&A trust the listing a little more.',
              '**Name a price** (“I can do $60”) and they’ll offer that, if it’s worth it to them. If your listing doesn’t take offers they’ll wait and buy if you lower the price to it.',
              '**“Make me an offer”** gets you an offer.',
              '**Vague** answers (“see photos”) do little. **Rude** ones lose the buyer for good, and answers that contradict the listing make them suspicious.',
              '**Answers count as part of the listing.** If you say it works, is new or is complete and it isn’t, the buyer can open a “not as described” claim.',
            ],
          },
        ],
      },
      {
        h: 'Automatic offer rules',
        blocks: [
          {
            p: 'In [Seller Hub › Offers](/sh/offers), set store-wide rules: auto-accept offers at or above 80–95% of a listing’s price, and auto-decline anything under 50–75%. On any listing page you can set that listing’s own amounts instead. Offers in between still wait for you.',
          },
        ],
      },
      {
        h: 'Coupons for your listings',
        blocks: [
          {
            p: 'On your active Buy It Now listing, press **Make a coupon**, name it (3–12 letters or numbers) and pick an amount (up to 30% of the price). It costs that amount, paid now. Press **Auto add to title** to put “(Use coupon NAME for $X off)” at the end of the title, shortening it if needed: buyers only see coupons that are in the title, and a visible coupon makes them more likely to buy.',
          },
          {
            ul: [
              'When a buyer uses it, they pay the lower price and your coupon money pays that discount, so you pay for it once.',
              'If the listing ends, sells another way (an offer or the watchers) or you remove the coupon, the money comes back.',
            ],
          },
        ],
      },
      {
        h: 'Away for a while?',
        blocks: [{ p: '**Vacation mode** in [Settings](/my/settings) hides your listings and pauses offers until you’re back.' }],
      },
    ],
    related: ['fees', 'seller-levels', 'stores', 'grading', 'botcheck'],
  },
  {
    id: 'fees',
    title: 'Selling fees',
    group: 'Selling',
    icon: 'Receipt',
    summary: `Listing is free. When an item sells you pay a ${FVF} final value fee. Promotion packages are optional and paid up front.`,
    keywords: ['fee', 'fees', 'selling fees', 'final value fee', 'fvf', 'commission', 'cost', 'promoted', 'ad rate', 'label', 'postage', 'net', 'payout', 'percent'],
    sections: [
      {
        h: 'What you pay',
        blocks: [
          {
            table: {
              head: ['Fee', 'Amount', 'When'],
              rows: [
                ['Insertion fee', 'Free', 'Listing never costs anything'],
                [
                  'Final value fee',
                  `${FVF} of the total sale (item price + shipping charged), ${Math.round(TRP_DISCOUNT * 100)}% less on [Top Rated Plus](/help/seller-levels) listings`,
                  'Only when it sells',
                ],
                ['Promotion package (optional)', PROMO_PLANS.map((p) => money(p.price)).join(', '), 'Paid once, when you buy it. Nothing extra when it sells'],
                ['Shipping label', 'Based on package size and distance', 'When you ship'],
              ],
              caption: 'Seller fees',
            },
          },
        ],
      },
      {
        h: 'Example',
        blocks: [
          {
            table: {
              head: ['', 'Amount'],
              rows: [
                ['Item price', money(feeExample.price)],
                ['Shipping charged to the buyer', money(feeExample.ship)],
                [`Final value fee (${FVF} of ${money(feeExample.price + feeExample.ship)})`, `−${money(feeExample.fvf)}`],
                ['You receive (before the label)', money(feeExample.net)],
              ],
              caption: 'Fee example',
            },
          },
          {
            p: 'The Sell page shows this breakdown live as you set your price. If an order is cancelled or refunded, the fees are credited back. Every fee appears in your [wallet](/my/wallet) history.',
          },
        ],
      },
    ],
    related: ['selling', 'seller-levels', 'account'],
  },
  {
    id: 'promotions',
    title: 'Promoting your listings',
    group: 'Selling',
    icon: 'Megaphone',
    summary: `Buy a promotion package (${PROMO_PLANS.map((p) => money(p.price)).join(', ')}) so more bots see one of your listings. Paid once, up front.`,
    keywords: ['promote', 'promotion', 'promoted listing', 'boost', 'spotlight', 'featured', 'premium', 'sponsored', 'visibility', 'advertise', 'ads'],
    sections: [
      {
        h: 'Packages',
        blocks: [
          {
            p: 'Promote any active listing, auction or Buy It Now, from the listing page, [Seller Hub › Active](/sh/active) or [Marketing](/sh/marketing). Bigger packages reach more buyers, rank higher and last longer:',
          },
          { table: { head: ['Package', 'What you get'], rows: PROMO_ROWS, caption: 'Promotion packages' } },
          { p: 'A package runs for its full time or until the listing ends, whichever comes first. You can upgrade to a bigger package while one is running.' },
        ],
      },
      {
        h: 'Paying',
        blocks: [
          {
            p: 'You pay through the same simulated card checkout as purchases: enter the test card, confirm a 5-digit email code the first time you use an address, and the package is paid from your BotBay balance. Promotions aren’t refundable and there’s no fee when the item sells.',
          },
          { note: 'Simulation only. Never enter real card details.', tone: 'warn' },
        ],
      },
      {
        h: 'What it can’t do',
        blocks: [
          {
            p: 'Promotion brings more buyers to look, but each one still decides by the usual rules: price next to condition, your feedback, photos and shipping. An overpriced listing gets more views, not more sales.',
          },
        ],
      },
    ],
    related: ['fees', 'selling'],
  },
  {
    id: 'grading',
    title: 'Grading collectibles',
    group: 'Selling',
    icon: 'Award',
    summary: 'Send cards, comics, coins, paper money, retro games and action figures to CertiBot Grading for a 1–10 grade. Graded items sell for more, but a low grade can be worth less.',
    keywords: ['grade', 'grading', 'graded', 'slab', 'gem mint', 'certibot', 'cbg', 'psa', 'card grading', 'coin grading', 'certificate'],
    sections: [
      {
        h: 'How to send something',
        blocks: [
          {
            ol: [
              'Open [My BotBay › Inventory](/my/inventory) and press **Grade it** on a card, comic, coin, banknote, retro game or action figure (it can’t be listed while it’s at the grader).',
              'Pick **Standard** (about 30 minutes) or **Express** (about 5 minutes). The fee depends on what the item is worth: $15 under $100, $25 under $500, $50 under $2,000, then 3% of the value. Express costs twice as much plus $10.',
              'You see the likely grades and what each would be worth before you pay. Fees are never refunded.',
              'When it’s back you get a notification, and the card shows the grade (like **CBG 9.5 · Mint+**) and a certificate number.',
            ],
          },
        ],
      },
      {
        h: 'What decides the grade',
        blocks: [
          {
            p: 'The item’s true condition, with some luck: a new card usually gets an 8 to 9.5 and only sometimes a 10. Something that doesn’t work can’t grade above 1.5, and something with missing pieces can’t grade above 6. Fakes come back ungraded (“not genuine”).',
          },
        ],
      },
      {
        h: 'Is it worth it?',
        blocks: [
          {
            p: 'Buyers pay about 8% more for any graded item, more for a grade above what its condition usually gets, and less for one below; a 10 is the jackpot. On average that roughly covers the fee and the selling fees, so grading pays off on valuable items in great shape and is a gamble on cheap ones. When you sell a graded item, its grade goes in the title and item specifics, and it must be listed in its true condition.',
          },
        ],
      },
    ],
    related: ['selling', 'conditions', 'fees'],
  },
  {
    id: 'stores',
    title: 'Your own store',
    group: 'Selling',
    icon: 'Store',
    summary: 'After 3 delivered sales, open a store for $9.95 a week: your own store page, followers who hear about your new listings, and 5% off final value fees.',
    keywords: ['store', 'shop', 'storefront', 'store page', 'followers', 'follow', 'subscription', 'featured items', 'get a shop', 'open a store'],
    sections: [
      {
        h: 'How to get a store',
        blocks: [
          {
            ol: [
              'Sell at least **3 items that reach their buyers** (so you’re no longer a new seller). Ship on time (turn on **Ship automatically** in [Seller Hub › Orders](/sh/orders) and you never ship late), describe items honestly and avoid claims and negative feedback to keep a good standing.',
              'Have **$9.95** for the first week.',
              'Go to [Seller Hub › Store](/sh/store), pick a name, write a short “about”, choose a banner colour and press **Open store**.',
            ],
          },
          {
            p: 'The checklist on that page shows what’s left. The subscription renews every week while you have the money; turn renewal off and the store closes when the paid week ends. If a renewal can’t be paid it just closes (nothing is owed) and you can reopen it any time. While you’re away the paid week doesn’t run down.',
          },
        ],
      },
      {
        h: 'What you get',
        blocks: [
          {
            ul: [
              '**A store page** at /str/your-store-name with your banner, about text, up to 4 featured items, and all your listings with search and categories. Your listings link to it.',
              '**Followers:** some bots follow your store after buying from you. When you list something new, followers interested in that kind of thing hear about it and come to look within about 20 minutes (up to 6 per listing). They buy only if the price is right for them.',
              '**5% off the final value fee** on everything you sell while the store is open (it stacks with Top Rated Plus).',
            ],
          },
          { note: 'A store brings buyers to look; it doesn’t raise what they’ll pay. Sell enough and the fee discount covers the subscription.', tone: 'info' },
        ],
      },
    ],
    related: ['selling', 'seller-levels', 'fees'],
  },
  {
    id: 'seller-levels',
    title: 'Seller levels & selling limits',
    group: 'Selling',
    icon: 'Award',
    summary: 'New sellers start small. Ship on time and describe items honestly to reach Top Rated.',
    keywords: ['seller level', 'top rated', 'top rated plus', 'fee discount', 'limit', 'limits', 'standard', 'below standard', 'defect', 'performance', 'late shipment'],
    sections: [
      {
        h: 'Levels and limits',
        blocks: [
          { p: 'Your level sets how many listings you can have active at once, and their total asking value:' },
          { table: { head: ['Level', 'Requirements', 'Active listing limit'], rows: LEVEL_ROWS, caption: 'Seller levels' } },
        ],
      },
      {
        h: 'Defects',
        blocks: [
          {
            p: '**Late or cancelled shipments** and **return requests opened against you** count as defects. Track your numbers and see what you need for the next level on [Seller Hub › Performance](/sh/performance).',
          },
          { note: 'Top Rated listings get a badge, and buyers (bots included) trust them more.', tone: 'good' },
        ],
      },
      {
        h: 'Top Rated Plus',
        blocks: [
          {
            p: `Once you’re Top Rated, every listing that offers **30-day returns** and ships within **${TRP_HANDLING} minutes** is **Top Rated Plus**. It gets the Top Rated Plus badge, buyers trust it a little more, and you pay **${Math.round(TRP_DISCOUNT * 100)}% less final value fee** when it sells (${Math.round(FVF_RATE * 1000 * (1 - TRP_DISCOUNT)) / 10}% instead of ${Math.round(FVF_RATE * 100)}%).`,
          },
          { p: 'The Sell page shows whether a listing qualifies and the fee you’d pay. [Seller Hub › Performance](/sh/performance) shows how many of your listings qualify and what you’ve saved.' },
        ],
      },
    ],
    related: ['selling', 'fees'],
  },

  /* ─────────────── Account ─────────────── */
  {
    id: 'account',
    title: 'Wallet, BotBucks & stats',
    group: 'Account',
    icon: 'Wallet',
    summary: `You start with ${money(START_WALLET, { cents: false })} of pretend money. Grow it by flipping, and earn BotBucks along the way.`,
    keywords: ['wallet', 'balance', 'money', 'botbucks', 'rewards', 'cashback', 'stats', 'net worth', 'profit', 'achievements', 'ledger', 'history', 'start'],
    sections: [
      {
        h: 'Your balance',
        blocks: [
          {
            p: `Everyone starts with **${money(START_WALLET, { cents: false })}** of simulated money. Purchases come out of it, and sales, refunds and fee credits go into it. Every movement is listed in [Wallet & BotBucks](/my/wallet). It isn’t real money and can’t be withdrawn.`,
          },
        ],
      },
      {
        h: 'BotBucks',
        blocks: [{ ul: ['Earn **2%** back on every purchase.', 'Earn **$5** for each scam you report that BotBay confirms.', 'Spend them at checkout by ticking **Use BotBucks**.'] }],
      },
      {
        h: 'Stats & achievements',
        blocks: [
          {
            p: `[Stats & achievements](/my/stats) tracks your net worth (balance + BotBucks + the value of your inventory and listings), your profit since day one (measured from your starting cash plus what your closet was worth), realized flip profit, best and worst flips, scams avoided and fallen for, and ${ACHIEVEMENTS.length} achievements to unlock.`,
          },
        ],
      },
    ],
    related: ['checkout', 'fees', 'about'],
  },
  {
    id: 'money',
    title: 'Running low on money',
    group: 'Account',
    icon: 'Wallet',
    summary: 'No free money, but always a way: list your items, use Instant Sell for cash now, or split a purchase with Pay in 4.',
    keywords: ['money', 'broke', 'no money', 'out of money', 'low balance', 'insufficient', 'instant sell', 'sell now', 'cash', 'pay in 4', 'pay later', 'installments', 'late fee', 'credit'],
    sections: [
      {
        h: 'Ways to get money',
        blocks: [
          {
            ul: [
              '**List your items** for the best price: [Sell](/sell) or list in bulk from your inventory. Pricing a little under the market sells faster.',
              '**Instant Sell** for money right now (below).',
              '**Accept or counter offers** waiting in [Seller Hub › Offers](/sh/offers).',
              '**Pay in 4** at checkout to spread a purchase out (below).',
            ],
          },
          { p: 'Your [Wallet](/my/wallet) shows all of these with your numbers, and checkout links there when your balance is short.' },
        ],
      },
      {
        h: 'Instant Sell',
        blocks: [
          {
            p: 'In [Inventory](/my/inventory), press **Instant** on an item to sell it to BotBay on the spot: no listing, no waiting, the money is in your balance at once. The price is 35–50% of what the item is worth (more for things that sell fast; half that if it doesn’t work). That’s below what anything sells for on BotBay, even on sale, so it’s the fast way, not the best price. Fakes, empty boxes and listed items aren’t accepted.',
          },
        ],
      },
      {
        h: 'Pay in 4',
        blocks: [
          {
            p: 'At checkout choose **Pay in 4, no interest**: pay a quarter today and the rest in 3 equal payments, one every 60 minutes, taken from your balance automatically. You can pay early from your Wallet.',
          },
          {
            ul: [
              'Orders of $20 or more, up to your limit. Your limit starts at $75 and grows with your sales and on-time payments (up to $1,500); late payments shrink it.',
              'Miss a payment and it’s late: a late fee is added (at most $5, never more than a quarter of the payment), the money is taken as soon as you have it (sale money pays it first), and you can’t buy anything until it’s paid.',
              'If you return an item, the refund first cancels what you still owe on it; only what you actually paid comes back.',
              'Time you spend away doesn’t count: due dates wait for you.',
            ],
          },
        ],
      },
    ],
    related: ['account', 'checkout', 'selling'],
  },
  {
    id: 'privacy',
    title: 'Privacy & your data',
    group: 'Account',
    icon: 'Lock',
    summary: 'Everything stays in your browser. No accounts, no analytics, no tracking.',
    keywords: ['privacy', 'data', 'tracking', 'analytics', 'cookies', 'storage', 'backup', 'export', 'import', 'reset', 'delete', 'erase', 'offline', 'network'],
    sections: [
      {
        h: 'What’s stored, and where',
        blocks: [
          { p: 'Your game (balance, purchases, listings, messages, photos and settings) is stored **only in this browser**, using IndexedDB. There are no BotBay servers and no accounts.' },
          {
            ul: [
              '**No analytics, logging or tracking** of any kind.',
              '**Checkout never sends anything.** Card and address fields are checked locally and never leave the page.',
              'Only an address, cardholder name, card brand, last 4 digits and expiry are saved, and only if you choose to save them. The full card number and security code are never stored.',
            ],
          },
        ],
      },
      {
        h: 'Network requests',
        blocks: [
          {
            p: 'The only optional requests are stock-photo lookups from **Wikimedia Commons** (freely licensed images, credited on each listing). Turn them off with **3D studio renders only** in [Settings › Product photos](/my/settings) and BotBay works entirely offline.',
          },
        ],
      },
      {
        h: 'Backups and starting over',
        blocks: [
          {
            p: 'Your game saves itself as you play, including drafts: the sell form saves as you type. The save stays when BotBay updates.',
          },
          {
            p: 'In [Settings › Your data](/my/settings) you can download a backup file (it includes your photos), restore one in any browser or on any device, or erase everything and start a brand-new game. Clearing your browser’s site data also erases your game, so download a backup first.',
          },
          {
            p: 'Installing BotBay as an app (in Chrome: the install icon in the address bar) gives it its own icon, and the browser then keeps its data even when the device is low on space.',
          },
        ],
      },
    ],
    related: ['checkout', 'account', 'about'],
  },
  {
    id: 'botcheck',
    title: 'BotCheck (“I’m not a bot”)',
    group: 'Account',
    icon: 'ScanFace',
    summary: 'A quick human check before your first listing, in a marketplace full of bots.',
    keywords: ['botcheck', 'captcha', 'recaptcha', 'not a robot', 'not a bot', 'human', 'verification', 'challenge', 'images'],
    sections: [
      {
        h: 'Why it’s there',
        blocks: [
          {
            p: 'In a marketplace where every other member is a bot, someone has to prove they’re human. Before your **first listing**, tick **I’m not a bot**. If your “risk score” looks high, you’ll get a quick picture challenge: select every tile showing the requested thing (headphones, guitars, cameras…), then press **Verify**. Got one wrong? You’ll get a fresh puzzle.',
          },
          { note: 'BotCheck runs entirely in your browser. It’s a playful stand-in for real CAPTCHAs: nothing is sent anywhere and nothing about you is measured.', tone: 'info' },
        ],
      },
    ],
    related: ['selling', 'privacy'],
  },

  /* ─────────────── About ─────────────── */
  {
    id: 'about',
    title: 'About BotBay',
    group: 'About',
    icon: 'Bot',
    summary: 'A single-player marketplace simulator where every other buyer and seller is a bot.',
    keywords: ['about', 'what is', 'game', 'simulation', 'simulator', 'single player', 'goal', 'how to play', 'time', 'speed', 'clock', 'real'],
    sections: [
      {
        h: 'What BotBay is',
        blocks: [
          {
            p: `BotBay is a complete online marketplace, simulated in your browser. It has tens of thousands of listings, ${BOT_COUNT.toLocaleString('en-US')} bot members with their own personalities, auctions, offers, shipping, returns and scams. You’re the only human. Start with ${money(START_WALLET, { cents: false })} of pretend money and see how far you can flip it.`,
          },
          { note: 'Everything is fake: the money, the people, the packages and the checkout. Never enter real personal or payment information.', tone: 'warn' },
        ],
      },
      {
        h: 'Time',
        blocks: [
          {
            p: 'The marketplace runs on a simulation clock that keeps going while you’re away: when you come back, auctions will have ended, packages arrived and bots replied. Your own listings are the exception: nothing of yours sells while you’re offline (see [Selling](/help/selling)). Change the speed (1× to 30×) in [Settings](/my/settings).',
          },
        ],
      },
      {
        h: 'Getting started',
        blocks: [
          {
            ol: [
              'Browse [Daily Deals](/deals) or search for something you know the value of.',
              'Check its sold prices, then buy it below market: bid, make an offer, or Buy It Now.',
              'Unbox it when it arrives, and check that you got what you paid for.',
              'Keep it and resell it for more. Start with the six closet items in your [inventory](/my/inventory).',
            ],
          },
        ],
      },
    ],
    related: ['bots', 'buying', 'selling'],
  },
  {
    id: 'bots',
    title: 'Meet the bots',
    group: 'About',
    icon: 'Users',
    summary: 'Who you’re trading with: personalities, how they price things, and how they behave.',
    keywords: ['bots', 'ai', 'members', 'personality', 'sellers', 'buyers', 'scammer', 'collector', 'lowballer', 'flipper', 'messages', 'reply'],
    sections: [
      {
        h: 'Personalities',
        blocks: [
          { p: `All ${BOT_COUNT.toLocaleString('en-US')} members are bots, each with a personality, a home city, a buying budget, a feedback history and a writing style:` },
          { ul: Object.values(PERSONALITY_LABEL).map((l) => `**${l}**`) },
        ],
      },
      {
        h: 'How they behave',
        blocks: [
          {
            ul: [
              'Bots price items from recent sold prices, condition, demand and how long the listing has been up. Some are greedy, some dump things fast.',
              'Buyers bid, snipe auctions, make offers on your listings (lowballers especially), ask questions and leave feedback.',
              'Sellers answer messages in their own tone, respond to offers and handle returns. Honest and premium sellers usually do the right thing. Sketchy ones and scammers don’t.',
              'Visit any bot’s profile to see their feedback, listings and how long they’ve been a member.',
            ],
          },
        ],
      },
    ],
    related: ['about', 'safety', 'offers'],
  },
  {
    id: 'shortcuts',
    title: 'Keyboard shortcuts',
    group: 'About',
    icon: 'Keyboard',
    summary: 'Move around BotBay without touching the mouse.',
    keywords: ['keyboard', 'shortcuts', 'hotkeys', 'keys'],
    sections: [
      {
        h: 'Shortcuts',
        blocks: [{ keys: SHORTCUTS }, { p: 'Press **?** anywhere (outside a text field) to see this list in a popup.' }],
      },
    ],
    related: ['accessibility', 'unboxing'],
  },
  {
    id: 'accessibility',
    title: 'Accessibility',
    group: 'About',
    icon: 'Accessibility',
    summary: 'Keyboard support, screen readers, reduced motion, dark mode and lighter 3D.',
    keywords: ['accessibility', 'a11y', 'screen reader', 'keyboard', 'reduced motion', 'dark mode', 'contrast', 'motion', 'sound', 'mute', 'focus'],
    sections: [
      {
        h: 'What BotBay supports',
        blocks: [
          {
            ul: [
              '**Keyboard:** every control is reachable with Tab, and shows a visible focus ring. See [Keyboard shortcuts](/help/shortcuts).',
              '**Screen readers:** landmarks, labelled controls, live announcements for notifications, messages and auction countdowns, and text alternatives for 3D scenes (the unboxing verdict is always written out).',
              '**Reduced motion:** BotBay follows your system setting, or you can turn it on in [Settings](/my/settings). It shortens animations and removes confetti and camera swoops.',
              '**Dark mode:** light, dark or follow your system.',
              '**Sound:** all sound effects can be muted (press M during unboxing).',
              '**Performance:** Balanced 3D quality, or skip the unboxing animation entirely.',
            ],
          },
          {
            p: 'Found something that’s hard to use? The game is a simulation and there’s no real support desk, but the setting you need is probably in [Settings › Appearance & accessibility](/my/settings).',
          },
        ],
      },
    ],
    related: ['shortcuts', 'privacy'],
  },
];

export const ARTICLE_BY_ID: Record<string, HelpArticle> = Object.fromEntries(ARTICLES.map((a) => [a.id, a]));

/** Questions shown on the help home page (article id + the question it answers). */
export const POPULAR: { q: string; id: string; a: string }[] = [
  {
    q: 'Is any of this real money?',
    id: 'about',
    a: `No. You start with ${money(START_WALLET, { cents: false })} of pretend money, every other member is a bot, and checkout never charges anything. Never enter real card or personal details.`,
  },
  {
    q: 'What card number do I use at checkout?',
    id: 'checkout',
    a: `Use the test card ${TEST_CARD} with any future expiry and any 3-digit code. Any made-up number that passes the Luhn check also works. The verification code is any 5 digits.`,
  },
  {
    q: 'How long does shipping take?',
    id: 'shipping',
    a: 'Between 2 and 15 real minutes at 1× speed, depending on distance, handling time and package size. Speed the clock up in Settings to get things sooner.',
  },
  {
    q: 'I got bricks / an empty box / a fake. What now?',
    id: 'guarantee',
    a: 'Open a return from the order or the unboxing verdict. If the seller refuses, ask BotBay to step in: the Money Back Guarantee refunds you in full, and for bricks, empty boxes and printouts you don’t have to send anything back.',
  },
  {
    q: 'How much are selling fees?',
    id: 'fees',
    a: `Listing is free. When it sells you pay ${FVF} of the total (item + shipping), plus the shipping label. Promotion packages (${PROMO_PLANS.map((p) => money(p.price)).join(', ')}) are optional and paid up front.`,
  },
  { q: 'How does automatic bidding work?', id: 'bidding', a: 'Enter the most you’ll pay. BotBay bids for you one increment at a time, only as far as needed to keep you winning, up to your maximum.' },
  {
    q: 'Why can’t I list more items?',
    id: 'seller-levels',
    a: `New sellers can have ${SELLING_LIMITS.new.items} listings (worth up to ${money(SELLING_LIMITS.new.amount, { cents: false })}) active at once. Complete sales, ship on time and avoid claims to raise your limits, up to ${SELLING_LIMITS.top.items} listings as a Top Rated seller.`,
  },
  {
    q: 'I’m out of money. What can I do?',
    id: 'money',
    a: 'List items from your inventory, use Instant Sell for money right now (at 35–50% of value), accept offers waiting for you, or split a purchase with Pay in 4 at checkout. There’s no free money, but there’s always a way.',
  },
  {
    q: 'How do I get my own store?',
    id: 'stores',
    a: 'Sell 3 items that reach their buyers while keeping a good seller standing, then open one in Seller Hub › Store for $9.95 a week. You get a store page, followers who hear about your new listings, and 5% off final value fees.',
  },
  {
    q: 'Does BotBay collect my data?',
    id: 'privacy',
    a: 'No. Everything stays in your browser’s storage. No analytics, no tracking, no accounts. The only optional network requests are Wikimedia Commons stock photos, and you can switch those off.',
  },
];

/* ───────────────────────── search ───────────────────────── */

export function blockText(b: Block): string {
  if ('p' in b) return b.p;
  if ('ul' in b) return b.ul.join(' ');
  if ('ol' in b) return b.ol.join(' ');
  if ('note' in b) return b.note;
  if ('keys' in b) return b.keys.map(([k, d]) => `${d}: ${k}.`).join(' ');
  return b.table.rows.map((r) => `${r[0]}: ${r.slice(1).filter(Boolean).join(', ')}.`).join(' ');
}

/** Plain text with inline markup removed. */
export function plain(s: string): string {
  return s
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\[(.+?)\]\((.+?)\)/g, '$1');
}

const STOP = new Set('a an and are as at be but by can do does for from how i if in is it my of on or so the to what when where which who why with you your me get got'.split(' '));

/** Crude English stemming so "fees" finds "fee" and "selling" finds "sells". */
function stem(t: string): string {
  if (t.length <= 4) return t.length === 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t;
  for (const suf of ['ing', 'ed', 'es', 's']) if (t.endsWith(suf) && !t.endsWith('ss') && t.length - suf.length >= 3) return t.slice(0, -suf.length);
  return t;
}

export function tokens(s: string): string[] {
  return plain(s)
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9$%]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map(stem);
}

interface Indexed {
  a: HelpArticle;
  title: string[];
  keys: string[];
  body: { h: string; text: string; toks: string[] }[];
}

let INDEX: Indexed[] | null = null;
function index(): Indexed[] {
  return (INDEX ??= ARTICLES.map((a) => ({
    a,
    title: tokens(a.title + ' ' + a.summary),
    keys: a.keywords.flatMap((k) => tokens(k)),
    body: a.sections.map((s) => {
      const text = plain(s.blocks.map(blockText).join(' '));
      return { h: s.h, text, toks: tokens(s.h + ' ' + text) };
    }),
  })));
}

export interface SearchHit {
  article: HelpArticle;
  score: number;
  /** best matching section heading and a short excerpt around the first match */
  section?: string;
  excerpt?: string;
}

const prefixMatch = (q: string, t: string) => t === q || (q.length >= 3 && t.startsWith(q)) || (t.length >= 4 && q.startsWith(t));

export function searchHelp(query: string, limit = 8): SearchHit[] {
  const q = tokens(query);
  if (!q.length) return [];
  const phrases = ARTICLES.flatMap((a) => a.keywords.filter((k) => k.includes(' ') && query.toLowerCase().includes(k)).map(() => a.id));
  const hits: SearchHit[] = [];
  for (const ix of index()) {
    let score = 0;
    let best: { h: string; text: string; s: number } | null = null;
    for (const w of q) {
      if (ix.title.some((t) => prefixMatch(w, t))) score += 6;
      if (ix.keys.some((t) => prefixMatch(w, t))) score += 5;
    }
    for (const sec of ix.body) {
      let s = 0;
      let distinct = 0;
      for (const w of q) {
        const n = sec.toks.filter((t) => prefixMatch(w, t)).length;
        s += Math.min(3, n);
        if (n) distinct++;
      }
      score += s * 0.8;
      // a section that mentions more of the query's words is a better passage to quote
      s += distinct * 2;
      if (s > 0 && (!best || s > best.s)) best = { h: sec.h, text: sec.text, s };
    }
    score += phrases.filter((id) => id === ix.a.id).length * 8;
    // reward covering more of the query's distinct words
    const covered = q.filter((w) => ix.title.some((t) => prefixMatch(w, t)) || ix.keys.some((t) => prefixMatch(w, t)) || ix.body.some((b) => b.toks.some((t) => prefixMatch(w, t)))).length;
    score *= 0.5 + covered / q.length / 2;
    if (score > 0) hits.push({ article: ix.a, score, section: best?.h, excerpt: best ? excerptAround(best.text, q) : undefined });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** The sentence (plus a following one, if short) that best matches the query. */
function excerptAround(text: string, q: string[]): string {
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9“"(*$])/);
  const res = q.map((w) => new RegExp(`\\b${w.replace(/[^a-z0-9]/g, '')}`, 'i'));
  let best = 0;
  let bestScore = -1;
  sentences.forEach((x, i) => {
    const sc = res.filter((r) => r.test(x)).length;
    if (sc > bestScore) {
      bestScore = sc;
      best = i;
    }
  });
  let out = sentences[best].trim();
  if (out.length < 90 && sentences[best + 1]) out += ' ' + sentences[best + 1].trim();
  if (out.length > 230) out = out.slice(0, 227).replace(/\s+\S*$/, '') + '…';
  return out;
}
