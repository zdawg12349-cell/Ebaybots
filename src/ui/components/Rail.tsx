import { useRef, useState, useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Listing } from '../../sim/types';
import { ListingCard, ListingCardSkeleton } from './ListingCard';
import { cx } from '../format';

export function Rail({
  title,
  listings,
  to,
  toLabel = 'See all',
  sponsored,
  subtitle,
  icon,
  loading,
}: {
  title: ReactNode;
  listings: Listing[];
  to?: string;
  toLabel?: string;
  sponsored?: boolean;
  subtitle?: ReactNode;
  icon?: ReactNode;
  loading?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: true });
  const update = () => {
    const el = ref.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 8, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 8 });
  };
  useEffect(update, [listings.length]);
  const scroll = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  if (!loading && !listings.length) return null;
  return (
    <section className="relative">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="section-title flex items-center gap-2">
            {icon}
            {title}
            {sponsored && <span className="text-[11px] font-semibold tracking-wide text-fg-3 uppercase">Sponsored</span>}
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-fg-3">{subtitle}</p>}
        </div>
        {to && (
          <Link to={to} className="link shrink-0 text-sm font-semibold">
            {toLabel}
          </Link>
        )}
      </div>
      <div className="relative">
        <div ref={ref} onScroll={update} className="scrollbar-none -mx-1 flex gap-4 overflow-x-auto scroll-smooth px-1 pb-2">
          {loading ? Array.from({ length: 6 }, (_, i) => <ListingCardSkeleton key={i} variant="rail" />) : listings.map((L) => <ListingCard key={L.id} L={L} variant="rail" />)}
        </div>
        <button
          aria-label="Scroll left"
          onClick={() => scroll(-1)}
          className={cx(
            'absolute top-[30%] -left-3 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface shadow-lg transition sm:grid',
            !edges.left && 'pointer-events-none opacity-0',
          )}
        >
          <ChevronLeft size={20} />
        </button>
        <button
          aria-label="Scroll right"
          onClick={() => scroll(1)}
          className={cx(
            'absolute top-[30%] -right-3 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface shadow-lg transition sm:grid',
            !edges.right && 'pointer-events-none opacity-0',
          )}
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </section>
  );
}
