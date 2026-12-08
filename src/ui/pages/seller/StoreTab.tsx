import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Store as StoreIcon, CheckCircle2, Circle, ExternalLink, Users, Star } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { useNow } from '../../../store/clock';
import type { StoreTheme } from '../../../store/types';
import { MAX_FEATURED, STORE_FEE, STORE_FVF_DISCOUNT, STORE_MIN_SALES, STORE_THEMES, openStore, setAutoRenew, setFeatured, storeRequirements, updateStore } from '../../../sell/store';
import { getBot } from '../../../bots/botGen';
import { Field, Toggle } from '../../components/ui';
import { ItemImage } from '../../components/ItemImage';
import { coverPhoto } from '../../../images/photos';
import { money, cx, timeLeft, dateShort } from '../../format';
import { HubHeader } from './SellerHub';

export const THEME_BG: Record<StoreTheme, string> = {
  teal: 'from-bb-teal to-bb-teal-700',
  violet: 'from-bb-violet to-bb-violet-600',
  orange: 'from-bb-orange to-bb-red',
  pink: 'from-pink-500 to-fuchsia-600',
  slate: 'from-slate-600 to-slate-900',
};

const PERKS = [
  'Your own store page with your name, an about section, a banner and featured items',
  'Buyers can follow your store; followers hear about your new listings and come to look',
  `${Math.round(STORE_FVF_DISCOUNT * 100)}% off the final value fee on everything you sell while it’s open`,
];

function ThemePicker({ value, onChange }: { value: StoreTheme; onChange: (t: StoreTheme) => void }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label="Banner colour">
      {STORE_THEMES.map((t) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={value === t}
          aria-label={t}
          onClick={() => onChange(t)}
          className={cx('h-8 w-8 rounded-full bg-gradient-to-br', THEME_BG[t], value === t && 'ring-2 ring-fg ring-offset-2 ring-offset-surface')}
        />
      ))}
    </div>
  );
}

export default function StoreTab() {
  const store = useGame((s) => s.store);
  const listings = useGame((s) => s.listings);
  const now = useNow(30000);
  const [name, setName] = useState(store?.name ?? '');
  const [about, setAbout] = useState(store?.about ?? '');
  const [theme, setTheme] = useState<StoreTheme>(store?.theme ?? 'teal');
  const [err, setErr] = useState('');
  const open = store?.status === 'open';
  const req = storeRequirements();

  if (!open) {
    const checks = [
      { ok: req.salesOk, label: `Sell ${STORE_MIN_SALES} items that reach their buyers (${Math.min(req.sales, STORE_MIN_SALES)}/${STORE_MIN_SALES})` },
      { ok: req.standingOk, label: 'Good seller standing: ship on time, avoid claims and negative feedback' },
      { ok: req.moneyOk, label: `Have ${money(STORE_FEE)} for the first week` },
    ];
    return (
      <div className="space-y-5">
        <HubHeader title="Store" sub={store ? `${store.name} is closed. Reopen it whenever you like: your ${store.followers.length} followers are waiting.` : 'Get your own store on BotBay.'} />
        <section className="card overflow-hidden" data-testid="store-pitch">
          <div className={cx('bg-gradient-to-br p-6 text-white', THEME_BG[theme])}>
            <StoreIcon size={28} />
            <h2 className="mt-2 text-xl font-black">{store ? 'Reopen your store' : 'Open a store'}</h2>
            <p className="text-sm opacity-90">{money(STORE_FEE)} a week, renewed automatically while you have the money. Turn renewal off any time.</p>
          </div>
          <div className="grid gap-6 p-6 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-bold">What you get</h3>
              <ul className="space-y-1.5 text-sm text-fg-2">
                {PERKS.map((p) => (
                  <li key={p} className="flex gap-2">
                    <Star size={14} className="mt-0.5 shrink-0 text-bb-orange" /> {p}
                  </li>
                ))}
              </ul>
              <h3 className="mt-5 mb-2 text-sm font-bold">How to get one</h3>
              <ul className="space-y-1.5 text-sm" data-testid="store-reqs">
                {checks.map((c) => (
                  <li key={c.label} className={cx('flex gap-2', c.ok ? 'text-bb-green' : 'text-fg-2')}>
                    {c.ok ? <CheckCircle2 size={16} className="shrink-0" /> : <Circle size={16} className="shrink-0" />} {c.label}
                  </li>
                ))}
              </ul>
            </div>
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const r = openStore(name, about, theme);
                if (!r.ok) return setErr(r.error ?? 'Couldn’t open it');
                setErr('');
                toast('Your store is open!', `${money(STORE_FEE)} paid for the first week.`, 'success');
              }}
            >
              <Field label="Store name" htmlFor="st-name" hint="3–30 characters">
                <input id="st-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="e.g. Retro Vault" />
              </Field>
              <Field label="About your store" htmlFor="st-about" hint="Optional, up to 300 characters">
                <textarea id="st-about" className="input min-h-20" value={about} maxLength={300} onChange={(e) => setAbout(e.target.value)} placeholder="What you sell and how you ship" />
              </Field>
              <div>
                <div className="mb-1 text-sm font-semibold">Banner colour</div>
                <ThemePicker value={theme} onChange={setTheme} />
              </div>
              {err && <p className="text-sm font-semibold text-bb-red">{err}</p>}
              <button className="btn-primary w-full" disabled={!req.met} data-testid="store-open">
                <StoreIcon size={16} /> {store ? 'Reopen' : 'Open'} store for {money(STORE_FEE)}/week
              </button>
              {!req.met && <p className="text-xs text-fg-3">Finish the checklist to open your store.</p>}
            </form>
          </div>
        </section>
      </div>
    );
  }

  const active = listings.filter((l) => l.status === 'active');
  const toggleFeatured = (id: string) => {
    const has = store.featured.includes(id);
    const next = has ? store.featured.filter((x) => x !== id) : [...store.featured, id];
    const r = setFeatured(next);
    if (!r.ok) toast(r.error ?? 'Couldn’t change it', undefined, 'error');
  };
  return (
    <div className="space-y-5">
      <HubHeader
        title="Store"
        sub={`${store.name} · open since ${dateShort(store.openedAt)}`}
        action={
          <Link to={`/str/${store.slug}`} className="btn-primary btn-sm" data-testid="store-view">
            <ExternalLink size={14} /> View your store
          </Link>
        }
      />
      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-3">
            <Users size={13} /> Followers
          </div>
          <div className="text-2xl font-black tabular-nums" data-testid="store-followers">
            {store.followers.length}
          </div>
          <p className="text-xs text-fg-3">Buyers who follow you after a purchase. They hear about new listings.</p>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-fg-3">Paid until</div>
          <div className="text-lg font-bold">{timeLeft(Math.max(0, store.paidUntil - now))} left</div>
          <Toggle
            id="st-renew"
            checked={store.autoRenew}
            onChange={(v) => {
              setAutoRenew(v);
              toast(v ? 'Renewal on' : 'Renewal off', v ? `${money(STORE_FEE)} each week while you have it.` : 'Your store closes when this week ends.', 'info');
            }}
            label="Renew every week"
          />
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-fg-3">Final value fee</div>
          <div className="text-lg font-bold">{Math.round(STORE_FVF_DISCOUNT * 100)}% off</div>
          <p className="text-xs text-fg-3">While the store is open, on every sale.</p>
        </div>
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-bold">Store details</h2>
        <Field label="Store name" htmlFor="st-name">
          <input id="st-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="About your store" htmlFor="st-about">
          <textarea id="st-about" className="input min-h-20" value={about} maxLength={300} onChange={(e) => setAbout(e.target.value)} />
        </Field>
        <ThemePicker value={theme} onChange={setTheme} />
        {err && <p className="text-sm font-semibold text-bb-red">{err}</p>}
        <button
          className="btn-secondary"
          onClick={() => {
            const r = updateStore(name, about, theme);
            if (!r.ok) return setErr(r.error ?? 'Couldn’t save');
            setErr('');
            toast('Store updated', undefined, 'success');
          }}
        >
          Save details
        </button>
      </section>
      <section className="card p-5">
        <h2 className="font-bold">Featured items</h2>
        <p className="mb-3 text-sm text-fg-2">
          Pick up to {MAX_FEATURED} of your active listings to show at the top of your store ({store.featured.length}/{MAX_FEATURED}).
        </p>
        {active.length === 0 ? (
          <p className="text-sm text-fg-3">
            No active listings.{' '}
            <Link to="/sell" className="link">
              List something
            </Link>
            : followers will hear about it.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {active.map((L) => {
              const on = store.featured.includes(L.id);
              return (
                <li key={L.id}>
                  <label className={cx('flex cursor-pointer items-center gap-3 rounded-xl border border-line p-2', on && 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10')}>
                    <input type="checkbox" checked={on} onChange={() => toggleFeatured(L.id)} disabled={!on && store.featured.length >= MAX_FEATURED} />
                    <ItemImage desc={coverPhoto(L)} alt="" className="h-10 w-10 shrink-0 rounded-lg" />
                    <span className="line-clamp-1 flex-1 text-sm">{L.title}</span>
                    <span className="text-sm font-semibold">{money(L.price)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {store.followers.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 font-bold">Followers</h2>
          <div className="flex flex-wrap gap-2">
            {store.followers.slice(0, 40).map((id) => (
              <Link key={id} to={`/usr/${id}`} className="chip">
                {getBot(id)?.handle ?? id}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
