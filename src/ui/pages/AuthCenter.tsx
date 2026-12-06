import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Box, CircleCheck, Footprints, Gem, Microscope, PackageCheck, Search, ShieldCheck, ShoppingBag, Siren, Truck, Undo2, Watch, WalletCards, type LucideIcon } from 'lucide-react';
import { LEAVES } from '../../catalog/taxonomy';
import { AUTH_THRESHOLD, getCatalog } from '../../catalog';
import type { Family } from '../../catalog/types';
import { searchListings } from '../../search/query';
import { useGame } from '../../store/game';
import { useNow } from '../../store/clock';
import type { Purchase } from '../../store/types';
import { ItemImage } from '../components/ItemImage';
import { Disclosure, EmptyState, SimNotice } from '../components/ui';
import { purchaseCover } from '../purchasePhoto';
import { searchHref } from '../searchUrl';
import { useTitle } from '../hooks';
import { cx, dateTime, money } from '../format';

/*
 * The Authentication Center: what the Authenticity Guarantee covers, how inspection works,
 * live counts of eligible products and listings, and the player's own authenticated orders.
 * Category thresholds come straight from the catalog taxonomy, so this page always matches
 * what checkout actually routes through the center.
 */

const CHECKS: Partial<Record<Family, { icon: LucideIcon; points: string[] }>> = {
  sneaker: {
    icon: Footprints,
    points: [
      'Stitching density and pattern',
      'Materials, glue lines and sole moulding',
      'Box label, SKU and size tag match',
      'Insole print and heel-tab details',
      'Odour and factory finish (yes, really)',
    ],
  },
  cardslab: { icon: WalletCards, points: ['Slab seal, hologram and label font', 'Certification number lookup', 'Card stock, print rosette and holo pattern', 'Grade on label matches the card'] },
  bag: {
    icon: ShoppingBag,
    points: ['Hardware weight, engraving and finish', 'Date code or serial and its placement', 'Leather grain, edge paint and stitch count', 'Lining, dust bag and authenticity card'],
  },
  watch: { icon: Watch, points: ['Movement inspection through the case back', 'Serial and reference numbers', 'Dial printing, lume and bezel alignment', 'Weight, bracelet clasp and end links'] },
  ring: { icon: Gem, points: ['Hallmarks and metal purity testing', 'Stone testing (diamond tester and loupe)', 'Setting quality and prong security', 'Weight against the stated specification'] },
  necklace: { icon: Gem, points: ['Clasp hallmarks and metal testing', 'Stone, pearl or pendant verification', 'Chain links, solder points and weight', 'Matches the listing photos and description'] },
};

interface Row {
  id: string;
  name: string;
  family: Family;
  min: number;
  products: number;
  listings: number;
}

function useEligible(): Row[] {
  return useMemo(() => {
    const items = getCatalog().items;
    return LEAVES.filter((l) => l.auth)
      .map((l) => ({
        id: l.id,
        name: l.name,
        family: l.family,
        min: l.auth!,
        products: items.filter((i) => i.categoryId === l.id && i.authEligible).length,
        listings: searchListings({ q: '', cat: l.id, auth: true }, { limit: 1 }).total,
      }))
      .sort((a, b) => a.min - b.min);
  }, []);
}

type AuthState = 'en_route' | 'inspecting' | 'passed' | 'failed';

function authState(p: Purchase, now: number): AuthState {
  if (p.status === 'auth_failed') return 'failed';
  if (p.status === 'auth_center') return 'inspecting';
  if (p.timeline.auth !== undefined && now >= p.timeline.auth) return 'passed';
  return 'en_route';
}

const STATE_UI: Record<AuthState, { label: string; cls: string }> = {
  en_route: { label: 'On its way to the center', cls: 'bg-surface-3 text-fg-2' },
  inspecting: { label: 'Being inspected', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300' },
  passed: { label: 'Passed: verified authentic', cls: 'bg-green-100 text-green-800 dark:bg-bb-green/15 dark:text-green-300' },
  failed: { label: 'Failed: refunded in full', cls: 'bg-red-100 text-red-800 dark:bg-bb-red/15 dark:text-red-300' },
};

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Truck,
    title: 'The seller ships to us',
    body: `When an eligible item sells for ${money(AUTH_THRESHOLD, { cents: false })} or more, it’s routed to the authentication center automatically. It adds about two minutes to delivery.`,
  },
  { icon: Microscope, title: 'Experts inspect it', body: 'Independent authenticators check the item, its packaging and its paperwork against the listing and against known genuine examples.' },
  { icon: BadgeCheck, title: 'Verified items continue to you', body: 'If it passes, it continues on its way marked as authenticated. You’ll get a notification at each step.' },
  { icon: Undo2, title: 'Fakes never reach you', body: 'Counterfeits, swapped models, empty boxes and bricks stay at the center. You’re refunded in full automatically, with nothing to send back.' },
];

export default function AuthCenter() {
  useTitle('Authentication Center');
  const rows = useEligible();
  const purchases = useGame((s) => s.purchases);
  const now = useNow(2000);
  const mine = purchases.filter((p) => p.auth);
  const passed = mine.filter((p) => authState(p, now) === 'passed').length;
  const caught = mine.filter((p) => p.status === 'auth_failed');
  const saved = caught.reduce((a, p) => a + p.price + p.shipping, 0);
  const totalListings = rows.reduce((a, r) => a + r.listings, 0);

  return (
    <div className="space-y-8">
      <div className="relative overflow-hidden rounded-3xl bg-bb-ink px-5 py-10 text-white sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-bb-teal/30 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-bb-violet/30 blur-3xl" aria-hidden />
        <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide uppercase">
              <ShieldCheck size={14} aria-hidden /> Authenticity Guarantee
            </span>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">The Authentication Center</h1>
            <p className="mt-2 max-w-xl text-white/80">
              Sneakers, trading cards, handbags, watches and fine jewelry that sell for {money(AUTH_THRESHOLD, { cents: false })} or more are inspected by independent experts before they reach you.
              It’s free and automatic, and if an item isn’t genuine, you get your money back.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to={searchHref({ auth: true })} className="btn-primary">
                <Search size={16} /> Shop authenticated items
              </Link>
              <Link to="/help/authenticity" className="btn bg-white/10 text-white hover:bg-white/20">
                How it works
              </Link>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-3">
            {[
              ['Eligible listings', totalListings.toLocaleString('en-US')],
              ['Categories covered', String(rows.length)],
              ['Cost to you', 'Free'],
              ['Added delivery time', '~2 min'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/10 p-4">
                <dt className="text-xs text-white/85">{k}</dt>
                <dd className="mt-0.5 text-2xl font-black tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <section aria-labelledby="how-h">
        <h2 id="how-h" className="section-title mb-4">
          How authentication works
        </h2>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card relative p-5">
              <span className="absolute top-4 right-4 text-3xl font-black text-fg-3/25" aria-hidden>
                {i + 1}
              </span>
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-bb-teal-50 text-bb-teal dark:bg-bb-teal/15">
                <s.icon size={22} aria-hidden />
              </span>
              <h3 className="mt-3 font-bold">{s.title}</h3>
              <p className="mt-1 text-sm text-fg-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="mine-h" className="card overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line p-5">
          <div>
            <h2 id="mine-h" className="text-lg font-bold">
              Your authenticated orders
            </h2>
            <p className="text-sm text-fg-3">Every order that went through the center, and what the authenticators found.</p>
          </div>
          {mine.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <CircleCheck size={16} className="text-bb-green" aria-hidden /> {passed} verified
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Siren size={16} className="text-bb-red" aria-hidden /> {caught.length} fake{caught.length === 1 ? '' : 's'} caught{saved > 0 ? ` (${money(saved)} refunded)` : ''}
              </span>
            </div>
          )}
        </div>
        {mine.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<PackageCheck size={28} />}
              title="No authenticated orders yet"
              body={`Buy an eligible item for ${money(AUTH_THRESHOLD, { cents: false })} or more and you can follow its inspection here.`}
              action={
                <Link to={searchHref({ auth: true })} className="btn-secondary btn-sm">
                  Browse eligible items
                </Link>
              }
            />
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {mine.slice(0, 12).map((p) => {
              const st = authState(p, now);
              return (
                <li key={p.id}>
                  <Link to={`/order/${p.id}`} className="flex items-center gap-4 p-4 hover:bg-surface-2">
                    <ItemImage desc={purchaseCover(p)} alt="" className="h-14 w-14 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 font-semibold sm:truncate">{p.title}</div>
                        <div className="text-xs text-fg-3">
                          {money(p.price)} · ordered {dateTime(p.timeline.placed)}
                        </div>
                      </div>
                      <span className={cx('mt-1.5 inline-block shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold sm:mt-0', STATE_UI[st].cls)}>{STATE_UI[st].label}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="elig-h">
        <h2 id="elig-h" className="section-title mb-1">
          What’s eligible
        </h2>
        <p className="mb-4 text-sm text-fg-2">
          An item qualifies when its product is valued at or above its category’s minimum, <strong>and</strong> it sells for {money(AUTH_THRESHOLD, { cents: false })} or more. Look for the{' '}
          <span className="font-semibold text-bb-teal">Authenticity Guarantee</span> badge on listings.
        </p>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const c = CHECKS[r.family];
            const Icon = c?.icon ?? Box;
            return (
              <div key={r.id} className="card flex flex-col p-5">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-bb-teal">
                    <Icon size={20} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-bold">{r.name}</h3>
                    <p className="text-xs text-fg-3">
                      Products valued {money(r.min, { cents: false })}+ · {r.products.toLocaleString('en-US')} products · {r.listings.toLocaleString('en-US')} live listings
                    </p>
                  </div>
                </div>
                {c && (
                  <>
                    <div className="mt-3 text-xs font-bold tracking-wide text-fg-3 uppercase">What we check</div>
                    <ul className="mt-1 space-y-1 text-sm text-fg-2">
                      {c.points.map((x) => (
                        <li key={x} className="flex gap-2">
                          <CircleCheck size={15} className="mt-0.5 shrink-0 text-bb-teal" aria-hidden /> {x}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <div className="mt-auto pt-4">
                  <Link to={searchHref({ cat: r.id, auth: true })} className="link inline-flex items-center gap-1 text-sm">
                    Shop {r.name} <span aria-hidden>→</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="afaq-h" className="card p-5">
        <h2 id="afaq-h" className="section-title mb-1">
          Questions
        </h2>
        <Disclosure title="Does authentication cost anything?">
          <p className="text-sm text-fg-2">No. It’s included on every eligible order, and it’s automatic: there’s nothing to opt into.</p>
        </Disclosure>
        <Disclosure title="What happens if my item fails?">
          <p className="text-sm text-fg-2">
            It never leaves the center. You’re refunded the full price plus shipping straight to your BotBay balance, and the seller’s account is flagged. You don’t need to open a return.
          </p>
        </Disclosure>
        <Disclosure title="Does authentication check the condition too?">
          <p className="text-sm text-fg-2">
            Authenticators confirm the item is genuine and is the model that was listed. Condition differences, like a “like new” item that turns out heavily worn, are covered by the{' '}
            <Link to="/help/guarantee" className="link">
              Money Back Guarantee
            </Link>{' '}
            instead.
          </p>
        </Disclosure>
        <Disclosure title="Why wasn’t my order authenticated?">
          <p className="text-sm text-fg-2">
            Either the product is valued below its category’s minimum, or it sold for less than {money(AUTH_THRESHOLD, { cents: false })}. Checkout shows the Authenticity Guarantee badge on every item
            that will be inspected.
          </p>
        </Disclosure>
        <Disclosure title="Do items I sell go through authentication?">
          <p className="text-sm text-fg-2">No. Your sales ship directly to the buyer, so describe them honestly: a bot that receives something other than what you listed will open a return.</p>
        </Disclosure>
      </section>

      <SimNotice className="text-center" />
    </div>
  );
}
