import {
  Gavel,
  Trophy,
  XCircle,
  HandCoins,
  BadgeDollarSign,
  MessageCircle,
  Truck,
  PackageCheck,
  Search,
  TrendingDown,
  Timer,
  Star,
  Scale,
  Award,
  HelpCircle,
  Info,
  type LucideIcon,
} from 'lucide-react';
import type { NotifType } from '../../store/types';
import { cx } from '../format';

const MAP: Record<NotifType, [LucideIcon, string]> = {
  outbid: [Gavel, 'bg-red-100 text-bb-red dark:bg-red-500/15'],
  won: [Trophy, 'bg-green-100 text-bb-green dark:bg-green-500/15'],
  lost: [XCircle, 'bg-surface-3 text-fg-3'],
  offer: [HandCoins, 'bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/20'],
  sold: [BadgeDollarSign, 'bg-green-100 text-bb-green dark:bg-green-500/15'],
  message: [MessageCircle, 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'],
  shipping: [Truck, 'bg-bb-teal-50 text-bb-teal-700 dark:bg-bb-teal/15 dark:text-bb-teal-100'],
  delivered: [PackageCheck, 'bg-bb-orange-50 text-bb-orange dark:bg-bb-orange/15'],
  saved_search: [Search, 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'],
  price_drop: [TrendingDown, 'bg-green-100 text-bb-green dark:bg-green-500/15'],
  ending: [Timer, 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'],
  feedback: [Star, 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'],
  case: [Scale, 'bg-bb-violet-50 text-bb-violet dark:bg-bb-violet/20'],
  achievement: [Award, 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'],
  question: [HelpCircle, 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'],
  system: [Info, 'bg-surface-3 text-fg-2'],
};

export function NotifIcon({ type, size = 16 }: { type: NotifType; size?: number }) {
  const [I, cls] = MAP[type] ?? MAP.system;
  return (
    <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full', cls)} aria-hidden>
      <I size={size} />
    </span>
  );
}
