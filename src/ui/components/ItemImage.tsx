import { useEffect, useState, memo } from 'react';
import { ImageOff } from 'lucide-react';
import { getItem } from '../../catalog';
import { useGame } from '../../store/game';
import { loadPhoto } from '../../lib/persist';
import { requestRender } from '../../render/renderService';
import { leafImages, peekLeafImages, pickStock, type WebImage } from '../../images/webImages';
import { PHOTO_PX, photoKey, stockRenderSpec, type PhotoDesc, type PhotoSize } from '../../images/photos';
import { useInView } from '../hooks';
import { cx } from '../format';

/*
 * Resolves a photo descriptor to an image URL: player uploads (IndexedDB), Wikimedia stock
 * photos (when enabled), or offscreen studio renders of the exact unit. Everything is lazy:
 * nothing is fetched or rendered until the image is near the viewport.
 */

const uploadUrls = new Map<string, string>();
const badWeb = new Set<string>();

export async function uploadUrl(id: string): Promise<string | null> {
  const hit = uploadUrls.get(id);
  if (hit) return hit;
  const b = await loadPhoto(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  uploadUrls.set(id, u);
  return u;
}

export interface PhotoState {
  url: string | null;
  loading: boolean;
  failed: boolean;
  credit: WebImage | null;
  isStock: boolean;
}

export function usePhoto(desc: PhotoDesc | null, size: PhotoSize, opts: { enabled?: boolean; localOnly?: boolean; priority?: number } = {}): PhotoState & { onError: () => void } {
  const photoSource = useGame((s) => s.settings.photoSource);
  const enabled = opts.enabled ?? true;
  const web = photoSource === 'web' && !opts.localOnly;
  const key = desc ? `${photoKey(desc)}|${size}|${web ? 'w' : 'r'}` : '';
  const [st, setSt] = useState<PhotoState & { key: string; forceRender?: boolean }>({ key: '', url: null, loading: true, failed: false, credit: null, isStock: false });
  const [forceRender, setForceRender] = useState(false);

  useEffect(() => {
    if (!desc || !enabled) return;
    let cancelled = false;
    let unsub = () => {};
    const isStock = desc.kind === 'stock';
    const viaRender = (spec: ReturnType<typeof stockRenderSpec>) => {
      unsub = requestRender(
        { ...spec, size: PHOTO_PX[size] },
        (url) => {
          if (!cancelled) setSt({ key, url, loading: false, failed: !url, credit: null, isStock });
        },
        opts.priority ?? 1,
      );
    };
    if (desc.kind === 'render') viaRender(desc.spec);
    else if (desc.kind === 'upload') {
      void uploadUrl(desc.id).then((url) => {
        if (!cancelled) setSt({ key, url, loading: false, failed: !url, credit: null, isStock: false });
      });
    } else {
      const item = getItem(desc.itemId);
      const leaf = item.categoryId;
      const useWeb = web && !forceRender;
      const apply = (imgs: WebImage[] | null | undefined) => {
        if (cancelled) return;
        if (imgs && imgs.length) {
          const pick = pickStock(imgs, desc.itemId);
          if (!badWeb.has(pick.thumb)) {
            setSt({ key, url: pick.thumb, loading: false, failed: false, credit: pick, isStock: true });
            return;
          }
        }
        viaRender(stockRenderSpec(desc.itemId));
      };
      if (!useWeb) viaRender(stockRenderSpec(desc.itemId));
      else {
        const peek = peekLeafImages(leaf);
        if (peek !== undefined) apply(peek);
        else void leafImages(leaf).then(apply);
      }
    }
    return () => {
      cancelled = true;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, forceRender]);

  const cur = st.key === key ? st : { url: null, loading: true, failed: false, credit: null, isStock: desc?.kind === 'stock' };
  return {
    ...cur,
    onError: () => {
      if (cur.credit) {
        badWeb.add(cur.url ?? '');
        setForceRender(true);
      } else setSt((s) => ({ ...s, failed: true, url: null }));
    },
  };
}

function ItemImageInner({
  desc,
  alt,
  size = 'card',
  className,
  imgClassName,
  localOnly,
  priority,
  showStockTag,
  fit = 'cover',
}: {
  desc: PhotoDesc | null;
  alt: string;
  size?: PhotoSize;
  className?: string;
  imgClassName?: string;
  localOnly?: boolean;
  priority?: number;
  showStockTag?: boolean;
  fit?: 'cover' | 'contain';
}) {
  const [ref, inView] = useInView<HTMLDivElement>('400px');
  const p = usePhoto(desc, size, { enabled: inView, localOnly, priority });
  // track WHICH url finished loading (a cached blob can fire onLoad before any reset effect runs)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const loaded = !!p.url && loadedUrl === p.url;
  return (
    <div ref={ref} className={cx('relative overflow-hidden bg-surface-3', className)}>
      {(!p.url || !loaded) && !p.failed && <div className="skeleton absolute inset-0" aria-hidden />}
      {p.failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-fg-3">
          <ImageOff size={22} aria-hidden />
          <span className="text-[10px]">No photo</span>
        </div>
      )}
      {p.url && (
        <img
          src={p.url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          ref={(el) => {
            if (el && el.complete && el.naturalWidth > 0 && loadedUrl !== p.url) setLoadedUrl(p.url);
          }}
          onLoad={() => setLoadedUrl(p.url)}
          onError={p.onError}
          className={cx('absolute inset-0 h-full w-full transition-opacity duration-300', fit === 'cover' ? 'object-cover' : 'object-contain', loaded ? 'opacity-100' : 'opacity-0', imgClassName)}
        />
      )}
      {showStockTag && p.isStock && p.url && <span className="absolute bottom-1.5 left-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">Stock photo</span>}
    </div>
  );
}

export const ItemImage = memo(ItemImageInner);
