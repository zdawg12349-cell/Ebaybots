import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { persistStore, mergeDefaults } from '../lib/persist';
import type { GameState, LedgerType, NotifType } from './types';

export const START_WALLET = 1000;

export function initialState(): GameState {
  const now = Date.now();
  return {
    version: 1,
    createdAt: now,
    profile: {
      username: 'you',
      displayName: 'You',
      joined: now,
      home: { lat: 41.88, lon: -87.63, label: 'Chicago, IL' },
      avatarHue: 168,
      bio: '',
    },
    settings: {
      theme: 'system',
      muted: false,
      reducedMotion: false,
      skipUnboxing: false,
      photoSource: 'web',
      speed: 1,
      autoShip: false,
      vacation: false,
      quality: 'high',
    },
    clock: { baseSim: now, baseReal: now, speed: 1, lastProcessed: now },
    wallet: START_WALLET,
    botbucks: 0,
    ledger: [{ id: 'l0', t: now, type: 'start', amount: START_WALLET, memo: 'Welcome to BotBay! Starting balance (simulated money)' }],
    cart: [],
    watchlist: [],
    savedSearches: [],
    savedSellers: [],
    recentSearches: [],
    viewed: [],
    auctions: [],
    offers: [],
    orders: [],
    purchases: [],
    inventory: [],
    listings: [],
    drafts: [],
    sales: [],
    cases: [],
    threads: [],
    notifications: [],
    feedback: [],
    questions: [],
    botOffers: [],
    secondChance: [],
    reports: [],
    taken: [],
    checkout: { saved: null, verifiedEmails: [], askedToSave: false },
    achievements: {},
    stats: {
      scamsFallenFor: 0,
      scamsReported: 0,
      casesWon: 0,
      casesLost: 0,
      claimsAgainstMe: 0,
      unboxed: 0,
      snipes: 0,
      offersAccepted: 0,
      lateShipments: 0,
      falseReports: 0,
    },
    counters: { order: 0, listing: 0, id: 0 },
    onboarded: false,
  };
}

export const useGame = create<GameState>()(immer(() => initialState()));

const persistence = persistStore(
  'game',
  useGame,
  (s) => s,
  (saved) => mergeDefaults(initialState(), saved),
);
export const hydrateGame = persistence.hydrate;

/** Unique id helper (persisted counter, so ids never collide across reloads). */
export function nextId(prefix: string): string {
  let id = '';
  useGame.setState((s) => {
    s.counters.id += 1;
    id = `${prefix}${s.counters.id.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  });
  return id;
}

/**
 * A per-game salt for random rolls keyed on per-game counters (sale "su1", case "c4"…), so two
 * new games don't play out identically.
 */
export function gameSalt(): number {
  return Math.floor(useGame.getState().createdAt / 1000) % 2147483647;
}

/** Sim clock: sim time advances at `speed` × real time, and keeps running while the app is closed. */
export function simNow(): number {
  const c = useGame.getState().clock;
  return c.baseSim + (Date.now() - c.baseReal) * c.speed;
}

export function setSpeed(speed: number): void {
  const now = simNow();
  useGame.setState((s) => {
    s.clock.baseSim = now;
    s.clock.baseReal = Date.now();
    s.clock.speed = speed;
    s.settings.speed = speed;
  });
}

export function warp(ms: number): void {
  useGame.setState((s) => {
    s.clock.baseSim += ms;
  });
}

export function addLedger(type: LedgerType, amount: number, memo: string, ref?: string): void {
  const t = simNow();
  useGame.setState((s) => {
    s.counters.id += 1;
    s.ledger.unshift({ id: `l${s.counters.id}`, t, type, amount: Math.round(amount * 100) / 100, memo, ref });
    s.wallet = Math.round((s.wallet + amount) * 100) / 100;
    if (s.ledger.length > 600) s.ledger.length = 600;
  });
}

/**
 * Refund (part of) a purchase to the player. The part paid with BotBucks comes back as
 * BotBucks, the rest as balance; and the BotBucks the purchase earned are taken back in the
 * same proportion (from BotBucks first, then from the balance), so buying and returning never
 * makes money.
 */
/** A refund on a Pay in 4 order: cancel unpaid payments (last ones first). Returns how much it covered. */
function coverPlanWithRefund(orderId: string, cash: number): number {
  let covered = 0;
  useGame.setState((s) => {
    const plan = (s.payPlans ?? []).find((x) => x.orderId === orderId && x.status !== 'paid');
    if (!plan) return;
    let left = cash;
    for (const i of [...plan.installments].reverse()) {
      const owed = Math.round((i.amount - i.paid) * 100) / 100;
      if (owed <= 0 || left <= 0) continue;
      const take = Math.min(owed, left);
      i.amount = Math.round((i.amount - take) * 100) / 100;
      left = Math.round((left - take) * 100) / 100;
      covered = Math.round((covered + take) * 100) / 100;
    }
    if (plan.installments.every((i) => i.amount - i.paid <= 0.005 && (i.fee ?? 0) - (i.feePaid ?? 0) <= 0.005)) plan.status = 'paid';
  });
  return covered;
}

export function refundPurchaseMoney(purchaseId: string, amount: number, memo: string, ref?: string): void {
  const p = useGame.getState().purchases.find((x) => x.id === purchaseId);
  amount = Math.round(amount * 100) / 100;
  if (!p || amount <= 0) return;
  const frac = Math.min(1, amount / Math.max(0.01, p.price + p.shipping));
  const bbBack = Math.min(amount, Math.round((p.bbUsed ?? 0) * frac * 100) / 100);
  const claw = Math.round((p.bbEarned ?? 0) * frac * 100) / 100;
  let cash = Math.round((amount - bbBack) * 100) / 100;
  // bought with Pay in 4: the refund first cancels what's still owed on the order
  const covered = cash > 0 ? coverPlanWithRefund(p.orderId, cash) : 0;
  cash = Math.round((cash - covered) * 100) / 100;
  if (covered > 0) notify('system', `Refund of ${money(covered)} applied to Pay in 4`, `It cancelled payments you still owed on that order. ${p.title}`, '/my/wallet', { toast: false });
  if (cash > 0) addLedger('refund_in', cash, memo, ref);
  let fromWallet = 0;
  useGame.setState((s) => {
    const x = s.purchases.find((y) => y.id === purchaseId)!;
    x.bbUsed = Math.round(((x.bbUsed ?? 0) - bbBack) * 100) / 100;
    x.bbEarned = Math.round(((x.bbEarned ?? 0) - claw) * 100) / 100;
    const bb = s.botbucks + bbBack - claw;
    if (bb < 0) fromWallet = Math.round(-bb * 100) / 100;
    s.botbucks = Math.max(0, Math.round(bb * 100) / 100);
  });
  if (fromWallet > 0) addLedger('refund_out', -fromWallet, `BotBucks earned on a refunded purchase reversed · ${p.title}`, ref);
}

type Toast = { id: number; title: string; body?: string; kind: 'info' | 'success' | 'warn' | 'error'; link?: string };
type ToastListener = (t: Toast) => void;
const toastListeners = new Set<ToastListener>();
let toastSeq = 0;
export function onToast(fn: ToastListener): () => void {
  toastListeners.add(fn);
  return () => toastListeners.delete(fn);
}
export function toast(title: string, body?: string, kind: Toast['kind'] = 'info', link?: string): void {
  const t = { id: ++toastSeq, title, body, kind, link };
  toastListeners.forEach((fn) => fn(t));
}
export type { Toast };

const NOTIF_TOAST: Partial<Record<NotifType, Toast['kind']>> = {
  outbid: 'warn',
  won: 'success',
  lost: 'info',
  offer: 'info',
  sold: 'success',
  delivered: 'success',
  achievement: 'success',
  case: 'info',
  message: 'info',
  saved_search: 'info',
  ending: 'warn',
  question: 'info',
  shipping: 'info',
  price_drop: 'info',
  feedback: 'info',
};

export function notify(type: NotifType, title: string, body: string, link?: string, opts: { toast?: boolean } = {}): void {
  const t = simNow();
  useGame.setState((s) => {
    s.counters.id += 1;
    s.notifications.unshift({ id: `n${s.counters.id}`, t, type, title, body, link, read: false });
    if (s.notifications.length > 200) s.notifications.length = 200;
  });
  if (opts.toast !== false) toast(title, body, NOTIF_TOAST[type] ?? 'info', link);
}

export function money(n: number): string {
  if (Math.abs(n) < 0.005) n = 0;
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
