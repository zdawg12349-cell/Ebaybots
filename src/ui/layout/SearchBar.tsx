import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Search, Clock, X, Tag, Layers } from 'lucide-react';
import { autocomplete } from '../../search/textIndex';
import { getCatalog, getCategory } from '../../catalog';
import { useGame } from '../../store/game';
import { addRecentSearch, clearRecentSearches } from '../../sim/actions';
import { useHotkey } from '../hooks';
import { cx } from '../format';
import { searchHref } from '../searchUrl';

type Sugg = { text: string; kind: 'recent' | 'model' | 'brand' | 'category'; cat?: string };

export function SearchBar({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
  const nav = useNavigate();
  const loc = useLocation();
  const params = new URLSearchParams(loc.search);
  const [q, setQ] = useState(loc.pathname === '/search' ? (params.get('q') ?? '') : '');
  const [cat, setCat] = useState(loc.pathname === '/search' ? (params.get('cat') ?? '') : '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const recent = useGame((s) => s.recentSearches);
  const listId = useId();
  const tops = getCatalog().topIds;

  // keep the box in sync with the URL when navigating
  useEffect(() => {
    if (loc.pathname === '/search') {
      const p = new URLSearchParams(loc.search);
      setQ(p.get('q') ?? '');
      setCat(p.get('cat') && getCategory(p.get('cat')!)?.parentId === null ? p.get('cat')! : '');
    }
  }, [loc.pathname, loc.search]);

  useHotkey('/', (e) => {
    e.preventDefault();
    inputRef.current?.focus();
  });

  const suggestions: Sugg[] = useMemo(() => {
    const v = q.trim();
    if (!v) return recent.slice(0, 8).map((text) => ({ text, kind: 'recent' as const }));
    const out: Sugg[] = recent
      .filter((r) => r.toLowerCase().startsWith(v.toLowerCase()) && r.toLowerCase() !== v.toLowerCase())
      .slice(0, 2)
      .map((text) => ({ text, kind: 'recent' as const }));
    for (const s of autocomplete(v, 9)) {
      if (out.some((o) => o.text.toLowerCase() === s.lower)) continue;
      out.push({ text: s.text, kind: s.kind, cat: s.cat });
    }
    return out.slice(0, 10);
  }, [q, recent]);

  const go = (text: string, s?: Sugg) => {
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    if (s?.kind === 'category' && s.cat) {
      nav(searchHref({ cat: s.cat }));
      return;
    }
    const v = text.trim();
    if (v) addRecentSearch(v);
    nav(searchHref({ q: v, cat: cat || undefined }));
  };

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(suggestions.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(-1, a - 1));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const s = active >= 0 ? suggestions[active] : undefined;
      go(s ? s.text : q, s);
    }
  };

  const showList = open && suggestions.length > 0;
  return (
    <div ref={wrapRef} className={cx('relative', className)}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go(q);
        }}
        className="flex h-11 items-stretch overflow-hidden rounded-full border-2 border-bb-ink bg-surface focus-within:border-bb-teal dark:border-fg-3"
      >
        <span className="grid place-items-center pl-4 text-fg-3">
          <Search size={18} aria-hidden />
        </span>
        <input
          ref={inputRef}
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search for anything"
          aria-label="Search for anything"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className="min-w-0 flex-1 bg-transparent px-3 text-[15px] text-fg outline-none placeholder:text-fg-3"
        />
        {q && (
          <button type="button" onClick={() => setQ('')} className="px-2 text-fg-3 hover:text-fg" aria-label="Clear search">
            <X size={16} />
          </button>
        )}
        <select
          value={cat}
          onChange={(e) => setCat(e.target.value)}
          aria-label="Search in category"
          className="hidden max-w-44 border-l border-line bg-transparent px-3 text-xs text-fg-2 outline-none md:block"
        >
          <option value="">All Categories</option>
          {tops.map((id) => (
            <option key={id} value={id}>
              {getCategory(id)!.name}
            </option>
          ))}
        </select>
        <button type="submit" className="bg-bb-teal-600 px-5 text-sm font-bold text-white hover:bg-bb-teal-700 sm:px-7">
          Search
        </button>
      </form>
      {showList && (
        <ul id={listId} role="listbox" className="animate-fade absolute top-full right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-2xl border border-line bg-surface py-1.5 shadow-2xl">
          {!q.trim() && (
            <li className="flex items-center justify-between px-4 pt-1 pb-2 text-[11px] font-semibold tracking-wide text-fg-3 uppercase">
              Recent searches
              <button
                type="button"
                className="link normal-case"
                onMouseDown={(e) => {
                  e.preventDefault();
                  clearRecentSearches();
                }}
              >
                Clear
              </button>
            </li>
          )}
          {suggestions.map((s, i) => (
            <li
              key={`${s.kind}:${s.text}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={active === i}
              onMouseDown={(e) => {
                e.preventDefault();
                go(s.text, s);
              }}
              onMouseEnter={() => setActive(i)}
              className={cx('flex cursor-pointer items-center gap-3 px-4 py-2 text-sm', active === i ? 'bg-surface-3' : '')}
            >
              {s.kind === 'recent' ? (
                <Clock size={15} className="text-fg-3" />
              ) : s.kind === 'category' ? (
                <Layers size={15} className="text-fg-3" />
              ) : s.kind === 'brand' ? (
                <Tag size={15} className="text-fg-3" />
              ) : (
                <Search size={15} className="text-fg-3" />
              )}
              <span className="flex-1 truncate">
                <Highlight text={s.text} q={q} />
              </span>
              {s.kind === 'category' && <span className="text-xs text-fg-3">Category</span>}
              {s.kind === 'brand' && <span className="text-xs text-fg-3">Brand</span>}
              {s.kind === 'model' && s.cat && <span className="hidden text-xs text-fg-3 sm:inline">in {getCategory(s.cat)?.name}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Highlight({ text, q }: { text: string; q: string }) {
  const v = q.trim().toLowerCase();
  if (!v) return <>{text}</>;
  const i = text.toLowerCase().indexOf(v);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <strong className="font-bold">{text.slice(i, i + v.length)}</strong>
      {text.slice(i + v.length)}
    </>
  );
}
