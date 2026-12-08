# BotBay

**A single-player online marketplace simulator where every other buyer and seller is a bot.**

You start with $1,000 of fake money and a closet of things to sell. You can buy, bid, haggle, flip, unbox in 3D and dodge the scammers. More than 2,000 bots run 30,000+ live listings around you. They price items with a real market model, bid against you (snipers included), answer your messages in character, buy what you list when the price is right, and sometimes try to rip you off.

> ⚠️ **BotBay is a simulation.** All money is fake and nothing is ever bought, charged or shipped. Its checkout is clearly labelled as fake and must never be given real personal or card details. BotBay is an original project. It is not affiliated with any real marketplace, and the brands and products in it are fictional.

---

## Play in your browser (no install)

**https://zdawg12349-cell.github.io/Ebaybots/**

This works on any computer with a modern browser, including Chromebooks.

**Your game saves itself.** Everything is stored in that browser on that device: money, purchases, listings, drafts (the sell form autosaves as you type), messages, photos and settings. It stays when the site updates. To keep it extra safe:

- **Install it as an app.** In Chrome, use the install icon at the right of the address bar, or ⋮ → **Cast, save and share → Install page as app**. You get a BotBay icon on the shelf, and Chrome keeps an installed app's data even when the device is low on space.
- **Download a backup now and then:** **My BotBay → Settings → Your data → Download a backup**. The file holds everything, photos included. **Restore from backup** puts it back, in any browser or on any device. Saved card details are never included.
- Clearing the browser's site data for BotBay erases the save, so download a backup first.

The site is rebuilt and republished automatically by GitHub Actions (`.github/workflows/pages.yml`) every time this branch changes. **One-time setup:** in the repository on GitHub, go to **Settings → Pages**, and under **Build and deployment → Source**, choose **GitHub Actions**. Then open the **Actions** tab, pick **Deploy to GitHub Pages** and press **Run workflow** (or push any change).

---

## Quick start (run it yourself)

Requires Node 20+.

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command                 | What it does                                                                 |
| ----------------------- | ---------------------------------------------------------------------------- |
| `npm run dev`           | Vite dev server with hot reload                                              |
| `npm run build`         | Type-check both projects, then build the production bundle into `dist/`      |
| `npm run preview`       | Serve the production build                                                   |
| `npm test`              | Unit tests (Vitest): catalog, world, search speed, sim engine, help articles |
| `npm run e2e`           | Playwright end-to-end suite against the production build (desktop + phone)   |
| `npm run e2e:desktop`   | The same, desktop project only                                               |
| `npm run check`         | Prettier check + type-check + unit tests                                     |
| `npm run catalog:stats` | Print catalog size and generation time                                       |

The E2E suite builds the app and serves it on port 4173. Headless Chromium gets WebGL from SwiftShader, so the 3D renderer and the unboxing run in CI too. Every test starts a brand-new game in a fresh browser context. All requests that leave `localhost` are recorded and then blocked, so the runs are hermetic.

---

## Privacy and safety

- **No form data ever leaves the browser.** There are no analytics, no logging and no backend. The game is saved only in this browser's IndexedDB.
- **The checkout is visibly fake.** A banner stays at the top of the cart and checkout: _"⚠️ SIMULATION. This is a fake checkout. Do NOT enter real personal or card information. Nothing is charged or sent anywhere."_ A shorter warning sits next to the card fields.
- **Card numbers are never stored.** "Save these details for next time?" keeps only the address, name on card, expiry, brand and the last four digits (shown as •••• 4242). The full number and the CVV are never stored. Settings → **Forget saved details** removes the saved details, and they are always left out of a backup download.
- **The email code is fake.** No email is ever sent, and any 5 digits pass.
- **Photos.** Stock photos can come from Wikimedia Commons. Only a category search term is ever sent (for example, "headphones"), never anything about the player. Settings → Product photos → **3D studio renders only** turns this off completely. The E2E checkout test checks that no request carries form data and that Wikimedia is the only outside host contacted.
- **Real trademarks are avoided.** Brand names, logos and product names are made up.

---

## How to play

1. **Buy.** Search or browse, then use Buy It Now, add to cart, make an offer or bid in an auction (proxy bids, live countdowns, bot snipers; some auctions have a Buy It Now price until the first bid, and if you just miss out the seller may send a Second Chance Offer). Daily Deals have limited stock and a limit of 2 per buyer. Buy two or more things from one seller in a single checkout and many sellers combine shipping: one package, and each extra item ships 25–60% cheaper. Some sellers also run a volume discount ("Buy 2, save 5% · Buy 3+, save 10%") on their Buy It Now items. A **Low price!** tag marks Buy It Now listings at least 15% under the item's usual price; it's a good deal or a scam, so check the seller. At checkout the **Delivery** box lets you pay for Expedited or One-day shipping, or choose **Local pickup** (free) from a seller within 100 km; you then have 2 hours to press "I picked it up" on the order page. Packages are occasionally lost (refunded in full) or arrive damaged (return them free with "Arrived damaged"). Some sellers put a coupon code in the title ("(Use code SAVE5 for $5 off)"): type it in the **Coupon code** box at checkout. Watch something and you'll get a **📉 Price drop** alert if the seller cuts the price. At checkout you can **Give to charity** (10%, 15%, 20%, 25%, 50%, 75% or 100% of the order, added on top) and choose **Pay in 4** (a quarter now, three hourly payments, no interest if on time). Check out with the built-in test data: card `4242 4242 4242 4242`, any future expiry, any CVV.
2. **Wait for shipping.** It takes 2–15 real minutes at 1× speed. Settings → Simulation clock lets you speed up to 30× or skip ahead.
3. **Unbox** the package in 3D. Peel the tape, open the flaps, pull out the packing, lift the item out, then inspect it under a flashlight.
4. **Keep it or return it.** If the item isn't what the listing promised, open a case. Bots answer in character, and the BotBay Guarantee reviews the hidden truth.
5. **Flip it.** From your Inventory, "Sell this item" fills in the listing form for you, including studio photos of the item's true condition. Price it with the suggested-price panel and comps, review it, then post it. Bots buy when your price is below what they're willing to pay, and they compare: if the same item is on Daily Deals, they won't pay much more than the deal. Got a lot to sell? **List in bulk** puts several inventory items up at once with honest descriptions and recommended prices, and **Automatic relist** puts an unsold item straight back up (optionally a little cheaper each time). Reach Top Rated and offer 30-day returns with fast handling for Top Rated Plus: a badge and 10% off the final value fee. When you ship a sale you can add shipping insurance (or turn it on for every label in Seller Hub › Orders), so a lost or damaged package doesn't cost you the sale. Seller Hub › Marketing › Order discount lets you offer "Buy 2+, save N%" on your items, and the Sell form's **Donate to charity** gives 10–100% of the sale to a (fictional) charity: a Charity badge, a little more interest from buyers, and a lower fee on the donated part.
6. **Talk to buyers.** Answer bot questions in Seller Hub › Buyer questions: the bot replies ("I'm looking into it…") and then buys, offers, watches or passes depending on how helpful your answer was. A price in your answer ("I can do $60") becomes an offer; rude or contradictory answers lose the buyer, and anything you promise counts if they open a claim. Set **auto-accept / auto-decline** rules for offers in Seller Hub › Offers (or per listing).
7. **Coupons.** On your Buy It Now listing press **Make a coupon**, name it and pay its amount, then **Auto add to title** to put "(Use coupon NAME for $X off)" in the title. Buyers who see it are more likely to buy; when one uses it, the coupon money pays the discount, and unused coupons are refunded.
8. **Grade collectibles.** In Inventory, press **Grade it** on a card, comic, coin, banknote, retro game or action figure. CertiBot Grading (fictional) charges a fee and returns it with a 1–10 grade; graded items sell for more, low grades for less.
9. **Open a store.** After 3 delivered sales with a good standing, Seller Hub › Store opens your own store for $9.95 a week: a store page at /str/your-name, followers who hear about new listings, featured items and 5% off final value fees.
10. **Low on money?** There's no free money, but the Wallet's "Low on money?" panel lists the ways: list your items, **Instant Sell** them to BotBay for 35–50% of their value right now, accept waiting offers, or use Pay in 4 (with a limit that grows as you sell, late fees, and purchases paused until an overdue payment is paid).

Keyboard: press `?` anywhere for the shortcuts. `/` focuses search, `g` then `c` opens the cart, and so on.

---

## Architecture

```
src/
  catalog/      procedural catalog: 19 top / 92 leaf categories, 16,129 item types
  lib/          seeded RNG + hashing, IndexedDB persistence
  bots/         2,400 bots: identities, personalities, avatars, templates, behaviour ("brain")
  sim/          the world (37,000 listing slots), auctions, market helpers, the event engine
  pricing/      market value, condition multipliers, sold-price history, listing valuation, deals
  search/       inverted text index with typo tolerance, filters, facets, sorting
  sell/         the player's listing form → listings, drafts, validation
  checkout/     card/email validation, orders, the saved-details store
  shipping/     carriers, ETAs, routes and the tracking timeline
  returns/      cases, the Guarantee's decisions, return labels
  inventory/    the player's items, true condition, the starting closet
  economy/      fees (13% FVF), net worth, stats, achievements, seller levels
  images/       Wikimedia lookup + cache, photo descriptors (web photo or studio render)
  models3d/     procedural PBR models for every item family, with condition wear
  render/       offscreen studio renderer (photos), GTAO ambient occlusion, render queue
  unboxing3d/   the 3D unboxing: packaging, contents, director, animation, audio, particles
  store/        Zustand game store, persistent save, the sim clock, live (non-saved) state
  ui/           React pages, layout and components
```

**A deterministic world.** Everything that isn't the player's own state comes from one seed: the catalog, the bots, every listing in every slot and generation, bids, sold-price history and the bots' feedback. A listing slot turns over when its listing sells or ends, and the next generation is computed from `(seed, slot, generation)`. So 37,000 slots need no storage, a reload shows the same market, and only the player's choices are saved.

**The sim clock.** Sim time runs at 1×–30× real time, and you can skip ahead. The engine processes scheduled events (shipping steps, auction ends, bot offers and replies, case steps) on every tick and when the tab regains focus, so the market keeps moving while the tab is closed.

**While you're away, nothing of yours sells.** When the app has been closed for more than a few minutes, your listings pause: their end times, open offers and planned bids move back by the time you were gone. Bots still find your listings, view them and add them to their watchlists. Once you're back, those watchers return over the next few minutes and decide by the usual rules (price against value, photos, returns, your feedback): buy, make an offer, bid or keep watching. A well-priced, wanted item tends to sell quickly after you return; an overpriced one still doesn't.

**Auctions take real time.** Bots arrive over the auction's life, more of them for wanted, cheap or promoted items and toward the end. Most bid in steps and come back minutes or hours later to respond, some leave a hidden maximum, and some snipe in the last seconds. An outbid bot may come back if your bid is still below what the item is worth to it. Deal hunters stop penny auctions from selling for pennies.

**Promotions.** Pay once, through the simulated card checkout, for a $5 Boost (1 day), $10 Spotlight (3 days), $15 Featured (5 days) or $20 Premium (7 days) package on any active listing. Bigger packages bring more buyers, rank higher, and Featured or Premium are pinned in the sponsored spots and the home page. They never make a bot pay more than the item is worth to it.

**The pricing engine.** Every listing, the player's included, gets a value. It starts from the item type's market value and condition multiplier, then adjusts for recent sold comps, title and description keywords ("sealed", "tested", "cracked", "no cable", "READ"…), photo count, seller feedback, shipping cost, returns, demand and the time of listing. Each bot applies its own willingness-to-pay with personality noise. That one engine drives bot bids, offers, counteroffers, purchases of your listings and the suggested-price panel.

**Search.** An inverted index over titles and specifics with fuzzy matching ("did you mean…") and facet counts per item type. It answers queries over 30k+ listings in well under 100 ms; a unit test checks this. Results are virtualised.

**3D.** Item models are built procedurally from parametric "families" (phones, headphones, sneakers, guitars, watches, cards…). Organic shapes such as mice and controllers are sculpted shells with button seams, wheels and thumbsticks laid onto the surface; bags and consoles are lofted bodies, and a handbag's style (satchel, tote, bucket, clutch, quilted flap with chain, saddle, vanity case) and material (pebbled leather, patent, patterned canvas, woven) follow the model. They use PBR materials and wear that matches the item's true condition, and new items get film. Photos are rendered offscreen in a studio scene: a cyclorama, soft shadows, a local `RoomEnvironment` for image-based lighting (no HDRI downloads) and GTAO ambient occlusion. Photos are cached in IndexedDB. The unboxing is a React Three Fiber scene whose box size comes from the item's real dimensions plus padding. Its packaging depends on the seller and condition (retail box inside a shipper, reused box with old labels, crushed box with too much tape), and its sounds are synthesised with Web Audio. Ambient occlusion is skipped on software GL so slow machines stay smooth.

---

## Feature map

Each spec item and the files that implement it.

### §0 Tech

| Feature                                                                  | Where                                                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Vite + React + TypeScript, Tailwind v4                                   | `vite.config.ts`, `src/index.css`, `tsconfig.*.json`                          |
| Zustand store, IndexedDB save (older saves are merged over new defaults) | `src/store/game.ts`, `src/lib/persist.ts`                                     |
| Seeded RNG                                                               | `src/lib/rng.ts`                                                              |
| Simulation clock (speed, skip ahead)                                     | `src/store/clock.ts`, `src/sim/engine.ts`, `src/ui/pages/my/SettingsPage.tsx` |
| Code splitting, lazy 3D                                                  | `src/App.tsx`, `src/render/renderService.ts`, `src/ui/pages/UnboxPage.tsx`    |

### §1 Catalog

| Feature                                          | Where                                                  |
| ------------------------------------------------ | ------------------------------------------------------ |
| 16,129 item types with specifics, sizes, colours | `src/catalog/generator.ts`, `taxonomy.ts`, `colors.ts` |
| 30,000+ live listings                            | `src/sim/world.ts` (`SLOT_COUNT`)                      |
| Size/determinism tests                           | `src/catalog/catalog.test.ts`, `src/sim/world.test.ts` |

### §2 Images and 3D

| Feature                                                | Where                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Wikimedia stock photos with studio-render fallback     | `src/images/webImages.ts`, `src/images/photos.ts`, `src/ui/components/ItemImage.tsx` |
| Gallery: thumbnails, hover zoom, lightbox, keyboard    | `src/ui/components/Gallery.tsx`                                                      |
| Procedural PBR models with condition wear and film     | `src/models3d/` (`kit.ts`, `builders/*`)                                             |
| Studio renderer: soft shadows, environment light, GTAO | `src/render/renderCore.ts`, `src/render/ao.ts`                                       |

### §3 Marketplace

| Feature                                                                                                                                                                                                              | Where                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Home: hero carousel, Daily Deals, Trending, Recently viewed, Based on your watchlist, category tiles, Certified refurbished, Collectibles & Authenticity                                                             | `src/ui/pages/Home.tsx`, `src/ui/components/HeroCarousel.tsx`, `Rail.tsx`                                                                        |
| Daily Deals (seller-run sales + under-market picks), sale stock with a limit of 2 per buyer, buyers comparing against live deals                                                                                     | `src/pricing/deals.ts`, `src/ui/pages/DealsPage.tsx`, `src/bots/brain.ts`                                                                        |
| "Low price!" tag on Buy It Now listings 15%+ under the usual price (card badge, listing note with the scam warning, search filter)                                                                                   | `src/pricing/lowPrice.ts`, `src/ui/components/ListingCard.tsx`, `src/ui/pages/ListingPage.tsx`                                                   |
| Volume discounts: bot sellers' "Buy 2 / Buy 3+" savings on Buy It Now items, the player's own order discount, bots adding a second item                                                                              | `src/pricing/volume.ts`, `src/checkout/pricing.ts`, `src/bots/brain.ts`, `src/ui/pages/seller/Marketing.tsx`                                     |
| Charity listings: five fictional charities, 10–100% donated, badge, buyer boost, lower fee on the donation, reversed on refunds, Wallet › Charity                                                                    | `src/sell/charity.ts`, `src/bots/brain.ts`, `src/ui/pages/SellPage.tsx`, `src/ui/pages/my/WalletPage.tsx`                                        |
| Checkout donations: 10–100% of the order to a fictional charity, on top of the total, final even on refunds                                                                                                          | `src/sell/charity.ts`, `src/checkout/checkout.ts`, `src/ui/pages/CheckoutPage.tsx`, `src/ui/pages/OrderConfirmation.tsx`                         |
| Coupon codes in bot sellers' titles, entered at checkout, one listing each, never stacked with volume discounts                                                                                                      | `src/pricing/coupons.ts`, `src/sim/world.ts`, `src/checkout/pricing.ts`, `src/ui/pages/CheckoutPage.tsx`                                         |
| Price cuts on unsold Buy It Now listings and watchlist "Price drop" alerts                                                                                                                                           | `src/sim/world.ts`, `src/sim/engine.ts`, `src/ui/pages/listing/BuyBox.tsx`                                                                       |
| Search bar: live autocomplete, typo tolerance, recent searches, search in category                                                                                                                                   | `src/ui/layout/SearchBar.tsx`, `src/search/textIndex.ts`                                                                                         |
| Filters (category, price, condition, format, location, shipping, returns, seller rating, Top Rated, sold, on sale, refurbished, Authenticity Guarantee, item specifics), sorts, list/grid, pagination, sponsored tag | `src/ui/pages/SearchPage.tsx`, `src/search/query.ts`, `src/ui/searchUrl.ts`                                                                      |
| Saved searches with new-listing alerts                                                                                                                                                                               | `src/ui/pages/my/Saved.tsx`, `src/sim/engine.ts`                                                                                                 |
| Listing page: gallery, condition, price, shipping + ETA, returns, specifics, description, seller card, watch, share, report                                                                                          | `src/ui/pages/ListingPage.tsx`, `src/ui/pages/listing/*`                                                                                         |
| Buy It Now, cart, Make Offer (accept/decline/counter), auctions with proxy bids, bid history, reserve, snipers, Buy It Now on auctions, Second Chance Offers                                                         | `src/ui/pages/listing/BuyBox.tsx`, `OfferModal.tsx`, `BidHistoryModal.tsx`, `src/sim/auction.ts`, `src/sim/secondChance.ts`, `src/bots/brain.ts` |
| Similar / Sponsored / People also viewed rails                                                                                                                                                                       | `src/ui/pages/ListingPage.tsx`                                                                                                                   |
| Price history chart: 30d/90d/1y, per-condition lines, average, low–high band, tooltips, live updates                                                                                                                 | `src/ui/components/PriceChart.tsx`, `src/pricing/history.ts`                                                                                     |
| My BotBay: summary, purchases, bids & offers, watchlist, saved searches & sellers, recently viewed, messages, notifications, feedback, wallet & ledger, stats, settings                                              | `src/ui/pages/my/*`                                                                                                                              |
| Seller Hub: orders, active/unsold/drafts, views & watchers, offers, buyer questions, earnings chart, sell-through, promotions, performance (with Top Rated Plus), product research                                   | `src/ui/pages/seller/*`                                                                                                                          |
| Promotion packages ($5 / $10 / $15 / $20) bought through the simulated card checkout                                                                                                                                 | `src/sell/promote.ts`, `src/ui/pages/PromotePage.tsx`                                                                                            |
| Offline: listings pause, bots watch, watchers decide on return; realistic real-time auction bidding                                                                                                                  | `src/bots/brain.ts`, `src/sim/engine.ts`, `src/sim/auctionSim.ts`                                                                                |
| Trust: feedback (ratings, stars, comments), Money Back Guarantee, Authenticity Guarantee, seller levels                                                                                                              | `src/returns/cases.ts`, `src/ui/pages/CasePage.tsx`, `src/ui/pages/AuthCenter.tsx`, `src/economy/economy.ts`                                     |

### §4 Selling

| Feature                                                                                                                                       | Where                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Step-by-step form; "Review listing" dialog, then Post                                                                                         | `src/ui/pages/SellPage.tsx`, `src/sell/sell.ts`                                                       |
| Photos: picker (multiple), drag to reorder, cover, delete, IndexedDB blobs, studio photos                                                     | `src/ui/pages/sell/PhotoManager.tsx`, `src/lib/persist.ts`                                            |
| Title suggestions, category, the six conditions, specifics, BIN/offers/auction, suggested price + comps + chart, shipping, returns, promotion | `src/ui/pages/SellPage.tsx`, `src/pricing/engine.ts`                                                  |
| BotCheck ("I'm not a bot" with an image challenge) before the first listing                                                                   | `src/ui/components/BotCheck.tsx`                                                                      |
| Drafts                                                                                                                                        | `src/sell/sell.ts`, `src/ui/pages/seller/Drafts.tsx`                                                  |
| Automatic relist (up to 8 times, optional price drop and lowest price), status and turn-off on the listing page                               | `src/sell/sell.ts` (`autoRelist`), `src/bots/brain.ts`, `src/ui/pages/listing/MyListingPanel.tsx`     |
| List in bulk: several inventory items at once, honest descriptions, price presets, shared settings, studio photos, selling limits             | `src/sell/bulk.ts`, `src/ui/pages/BulkSellPage.tsx`                                                   |
| Answers to buyer questions: bots judge the answer, reply, then buy / offer / watch / pass; prices in answers become offers; claims count      | `src/bots/answers.ts`, `src/bots/brain.ts`, `src/sell/sell.ts`, `src/ui/pages/seller/Questions.tsx`   |
| Offer rules: store-wide and per-listing auto-accept / auto-decline                                                                            | `src/sell/offerRules.ts`, `src/ui/pages/seller/Offers.tsx`, `src/ui/pages/listing/MyListingPanel.tsx` |
| Player coupons: make (paid up front), auto add to title, remove, refunds when unused, the coupon money paying the buyer's discount            | `src/sell/coupons.ts`, `src/ui/pages/listing/MyListingPanel.tsx`, `src/bots/brain.ts`                 |
| Grading: fees, Standard/Express, grade odds by true condition, value by grade, graded titles and specifics, fakes returned ungraded           | `src/pricing/grades.ts`, `src/sell/grading.ts`, `src/ui/pages/my/GradeModal.tsx`                      |
| Your store: requirements, weekly subscription, store page, followers and new-listing alerts, featured items, 5% fee discount                  | `src/sell/store.ts`, `src/ui/pages/seller/StoreTab.tsx`, `src/ui/pages/StorePage.tsx`                 |

### §5 Bots

| Feature                                                                                                  | Where                                                                                         |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 2,400 bots: names, generated avatars, locations, join dates, 9 personalities                             | `src/bots/botGen.ts`, `src/bots/avatar.ts`, `src/bots/locations.ts`                           |
| Public profiles: bio, feedback, searchable/filterable items, items sold, store categories, contact, save | `src/ui/pages/ProfilePage.tsx`, `src/ui/pages/profile/SellerItems.tsx`, `src/bots/profile.ts` |
| Pricing intelligence and willingness-to-pay                                                              | `src/pricing/engine.ts`, `src/pricing/market.ts`                                              |
| Bots buy your listings, make offers, counter, ask questions, leave feedback; trade among themselves      | `src/bots/brain.ts`, `src/sim/engine.ts`, `src/sim/world.ts`                                  |
| Varied message and description templates (typos, formal, emoji)                                          | `src/bots/templates.ts`                                                                       |

### §6 Checkout

| Feature                                                                                                                                   | Where                                                                                              |
| ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Banner, card-side warning, validation (Luhn, expiry, CVV, email), 4242 placeholder                                                        | `src/ui/pages/CheckoutPage.tsx`, `src/checkout/checkout.ts`                                        |
| Save details / Autofill (•••• 4242) / Forget saved details                                                                                | `src/checkout/checkout.ts`, `src/ui/pages/my/SettingsPage.tsx`                                     |
| 5-digit email code: separate boxes, auto-advance, paste, resend cooldown                                                                  | `src/ui/components/CodeInput.tsx`, `src/ui/pages/CheckoutPage.tsx`                                 |
| Place order → 2–4 s processing → SVG checkmark + confetti → confirmation                                                                  | `src/ui/components/Confetti.tsx`, `src/ui/pages/OrderConfirmation.tsx`                             |
| Delivery box per seller: as listed, Expedited, One-day or Local pickup, with prices, ETAs and why an option isn't offered                 | `src/checkout/pricing.ts`, `src/ui/components/DeliveryPicker.tsx`, `src/ui/pages/CheckoutPage.tsx` |
| Pay in 4: limit from sales and payment history, automatic payments, late fees, purchases paused while overdue, refunds cancel what's owed | `src/checkout/payLater.ts`, `src/ui/pages/CheckoutPage.tsx`, `src/ui/pages/my/MoneyHelp.tsx`       |

### §7 Shipping

| Feature                                                                                                                                                                      | Where                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Combined shipping: one package per seller, each extra item at the seller's discount (not for sale or authenticated items)                                                    | `src/shipping/combined.ts`, `src/checkout/checkout.ts`, `src/ui/pages/CartPage.tsx`                                                    |
| ETA from seller location, handling, speed and size                                                                                                                           | `src/shipping/shipping.ts`, `src/shipping/geoData.ts`                                                                                  |
| Faster shipping (Expedited / One-day, priced from real postage; freight and international limits) and local pickup (100 km, 2-hour window, cancelled and refunded if missed) | `src/shipping/delivery.ts`, `src/shipping/tracker.ts`, `src/ui/pages/OrderPage.tsx`, `src/ui/components/ShipStatusText.tsx`            |
| Lost and damaged packages: lost ones refunded in full, damaged ones arrive a condition lower and go back free; seller-side shipping insurance                                | `src/shipping/transit.ts`, `src/shipping/tracker.ts`, `src/returns/cases.ts`, `src/sell/sell.ts`, `src/ui/pages/seller/SaleDetail.tsx` |
| Tracking timeline, live countdown, animated route map                                                                                                                        | `src/ui/pages/OrderPage.tsx`, `src/ui/components/TrackingMap.tsx`, `src/shipping/route.ts`, `src/shipping/tracker.ts`                  |
| Notifications on each step; "📦 Your package has arrived! Unbox it now."                                                                                                     | `src/sim/engine.ts`, `src/ui/layout/Toaster.tsx`                                                                                       |

### §8 Unboxing

| Feature                                                                                                                 | Where                                                                         |
| ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Box sized from the item's dimensions; packaging by condition and seller                                                 | `src/unboxing3d/packaging.ts`, `src/unboxing3d/contents.ts`                   |
| Corrugated texture, shipping label with your fake address and barcode                                                   | `src/unboxing3d/textures.ts`                                                  |
| Peel tape, open flaps, remove packing (particles), lift item, retail box and film, inspection turntable with flashlight | `src/unboxing3d/director.ts`, `animator.ts`, `particles.ts`, `UnboxStage.tsx` |
| Web Audio sounds, mute, skip animation                                                                                  | `src/unboxing3d/audio.ts`, `src/ui/pages/UnboxPage.tsx`                       |

### §9 Scams

| Feature                                                                                   | Where                                                                  |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Hidden truth per listing; scam odds from price, account age, photos, wording, personality | `src/sim/world.ts`, `src/sim/types.ts`                                 |
| Outcomes: bricks, empty box, knockoff, printout, wrong model, downgrade, honest mistakes  | `src/unboxing3d/contents.ts`, `src/inventory/inventory.ts`             |
| Subtle warning signs and reports                                                          | `src/ui/pages/ListingPage.tsx`, `src/ui/pages/listing/ReportModal.tsx` |

### §10 After delivery

| Feature                                                                                                                                                                                       | Where                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Return / report a problem with reasons, screenshots taken during the 3D inspection (camera button or `P`), bot replies, escalate to the Guarantee, false-claim penalty, timed return shipping | `src/ui/pages/ReturnPage.tsx`, `src/ui/pages/CasePage.tsx`, `src/returns/*`    |
| Confirm & keep → Inventory with the true condition                                                                                                                                            | `src/inventory/inventory.ts`, `src/ui/pages/my/Inventory.tsx`                  |
| Resell with pre-filled form and studio photos; claims against you if you overstate                                                                                                            | `src/inventory/inventory.ts`, `src/ui/pages/SellPage.tsx`, `src/sim/engine.ts` |
| Feedback for each order                                                                                                                                                                       | `src/ui/pages/OrderPage.tsx`, `src/ui/pages/my/Feedback.tsx`                   |

### §11 Economy

| Feature                                                                                                | Where                                                      |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| $1,000 start, 13% final value fee (10% off for Top Rated Plus), promotion packages, net earnings       | `src/economy/economy.ts`, `src/ui/pages/my/WalletPage.tsx` |
| Stats: P/L over time (from your day-one net worth), best flips, scams avoided/fallen for, seller level | `src/ui/pages/my/Stats.tsx`, `src/economy/economy.ts`      |
| Low on money: Instant Sell (35–50% of value, never a loop), the Wallet's "Low on money?" panel         | `src/sell/instantSell.ts`, `src/ui/pages/my/MoneyHelp.tsx` |
| 20 achievements                                                                                        | `src/economy/economy.ts`                                   |

### §12 Polish

| Feature                                                                                                                   | Where                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Responsive layout, mobile menu and filter drawers                                                                         | `src/ui/layout/Header.tsx`, `src/ui/pages/SearchPage.tsx`                                |
| Light/dark theme with accessible contrast tokens                                                                          | `src/index.css`                                                                          |
| Skeleton loaders, toasts, micro-interactions                                                                              | `src/ui/components/PageSkeleton.tsx`, `src/ui/layout/Toaster.tsx`                        |
| Keyboard navigation, skip link, shortcuts (`?`)                                                                           | `src/ui/components/ShortcutsLayer.tsx`, `src/ui/layout/Layout.tsx`                       |
| Footer + help pages written for the simulation, on-device assistant                                                       | `src/ui/layout/Footer.tsx`, `src/ui/pages/HelpPage.tsx`, `src/ui/pages/help/articles.ts` |
| Virtualised results; search < 100 ms                                                                                      | `src/ui/pages/SearchPage.tsx`, `src/search/search.test.ts`                               |
| Autosave with a session-start safety copy; never overwrites an unreadable save; full backups with photos; installable app | `src/lib/persist.ts`, `src/ui/pages/my/SettingsPage.tsx`, `public/manifest.webmanifest`  |

---

## Testing

- **Unit tests** (`npm test`) cover:
  - catalog size and determinism;
  - world size and proxy-bidding rules;
  - search speed and typo tolerance;
  - the sim engine end to end: buy → ship → unbox → keep → resell, claims, auctions, offers, messages, reports, and bots buying player listings;
  - realistic auctions: proxy rules, bots responding over real time rather than instantly, hot auctions drawing more bidders, no penny steals;
  - selling while offline: nothing sells while you're away, watchers decide when you return, overpriced items still don't sell; promotions (payment, upgrade, expiry, more views);
  - Daily Deals can't be flipped for profit: sale stock and the 2-per-buyer limit, no offers on sale items, no bot paying enough for a copy to cover the deal price and fees while a deal is live, and prices recovering over about a week after it ends;
  - Second Chance Offers (who gets one, at what price, delivery, buying, expiry), Buy It Now on auctions (the 30% rule, gone after the first bid, bots taking it on the player's auctions) and Top Rated Plus (who qualifies, the lower fee);
  - the Low price! tag and filters, volume discounts (who runs one, the tiers, nothing for sale, authenticated or agreed-price items, bots buying a second of the player's items), faster shipping (fees, freight and international limits, faster arrival), local pickup (distance, the 2-hour window, refunds when it's missed), lost and damaged packages for buyers and sellers (full refunds, downgraded items, insurance that pays out and costs more than it saves on average) and charity listings (the split, the lower fee, refunds taking the donation back);
  - combined shipping (who offers it, the discount, one package and what each item really paid, nothing for sale or authenticated items), automatic relist (the price drop, the lowest price, stopping, selling limits) and bulk listing (honest descriptions, shared settings, odd items left out, selling limits);
  - answers to buyer questions (what bots read in an answer, replies, offers at a named price, rude answers losing the buyer, the Q&A's small effect on other shoppers, promises counting in claims), checkout donations (the shares, the ledger, never refunded), price cuts and watchlist alerts, offer rules, coupons (bot codes at checkout, the player's coupon money paying the discount exactly once, refunds when unused, title fitting), grading (fees, timing, odds by condition, fakes, graded listings, and that it isn't a money machine), the store (requirements, the weekly fee, renewals and closing with nothing owed, followers, featured items, the fee discount), Instant Sell (the price, what it refuses, never a profitable loop) and Pay in 4 (the schedule, on-time payments, late fees, the purchase block, refunds cancelling what's owed, the clock pausing while away);
  - the help articles;
  - save safety: the safety copy, refusing to overwrite a save from a newer version.
- **End-to-end tests** (`npm run e2e`) cover:
  - the first visit;
  - every route;
  - the home carousel and sections;
  - search: autocomplete, typos, filters, sorts, views, sponsored results, saved searches;
  - the listing page: gallery, chart, watchlist, offers, auctions;
  - the fake checkout end to end, including save/autofill/forget and a network audit;
  - the cart;
  - the wallet limit;
  - selling: BotCheck, fees, review, sale, shipping, drafts;
  - promoting a listing: the four packages, the simulated card checkout with the email code and the checkmark, and that the card number is never stored;
  - Daily Deals stock and the limit of 2 per buyer, buying an auction's Buy It Now price, the sell form's 30% rule and the Top Rated Plus notes;
  - the Low price! filter and note, local pickup from checkout to "I picked it up", choosing Expedited at checkout, the insurance toggle and order discount, and the Sell form's charity preview;
  - combined shipping from the cart to the order, an auction relisting itself 10% cheaper, and listing several inventory items in bulk;
  - answering a buyer question and seeing the bot's reply, a coupon code and a donation at checkout, Pay in 4, making a coupon and auto-adding it to the title, offer rules, grading an item, opening a store and visiting its page, and Instant Sell;
  - after a purchase: tracking, delivery, 3D unboxing, keep, resell, returns and cases;
  - help and settings: theme, speed, backup with photos, restore, erase;
  - typing is never interrupted: pop-ups, checkout, the email code, the sell form, settings and search, each typed slowly across many clock ticks;
  - phone layouts.
- **Accessibility** (`tests/e2e/a11y.spec.ts`) runs axe-core with the WCAG 2.1 A/AA rules on every route in both light and dark mode. This includes forms in their error states.

## Design notes

- **Seller-run sales.** A few trusted bot sellers mark items down for a while. Their "Was $X" prices feed Daily Deals and the **On sale** filter, which keeps deals realistic without making honest sellers cheap.
- **Deals aren't a money machine.** A sale has stock (other buyers work through it until it sells out) and a limit of 2 per buyer, and takes no offers. Because everyone can see a deal, bots won't pay much more than its price for the same item from anyone else while it's live, and for about a week after it ends that pull fades back to normal. Watcher offers never stack on a sale. Buying deals is still a good way to get things cheaply; flipping them loses money after fees.
- **Seller tools without loopholes.** Combined shipping only ever takes money off shipping that was really charged, and sale items don't combine, so two units of a deal can't come in under the price buyers compare against. Automatic relist and bulk listing are shortcuts through the same checks as the Sell form, selling limits included.
- **Profit starts at zero.** Net worth includes the closet you start with. Profit is measured from your day-one net worth, so owning the closet is never counted as a gain.
- **Honest photos.** "Photograph your item" (automatic when you list from your inventory) renders the item in its true condition. Overstating the condition in your listing leads to bots filing not-as-described claims.
- **No external 3D assets.** Models, textures, the environment lighting and the sounds are all generated at runtime. The only optional network use is the Wikimedia photo lookup.
