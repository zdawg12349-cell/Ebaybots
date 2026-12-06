import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Star, Trash2, ChevronLeft, ChevronRight, Loader2, GripVertical } from 'lucide-react';
import { savePhoto, deletePhoto } from '../../../lib/persist';
import { useGame, nextId, toast } from '../../../store/game';
import { renderAngles } from '../../../render/renderService';
import { truthPhoto } from '../../../images/photos';
import type { InventoryItem } from '../../../store/types';
import type { Angle } from '../../../render/spec';
import { ItemImage } from '../../components/ItemImage';
import { cx } from '../../format';

export const MAX_PHOTOS = 12;

/** Downscale an uploaded image in the browser (max 1400px, WebP) before storing it in IndexedDB. */
export async function processImage(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/webp', 0.86));
}

function referenced(id: string): boolean {
  const s = useGame.getState();
  return s.listings.some((l) => l.photoIds.includes(id)) || s.drafts.some((d) => d.data.photoIds.includes(id));
}

/**
 * Listing photos: upload, reorder by drag (or the arrow buttons), set the cover, delete.
 * With `autoPhotograph`, an item from the inventory is photographed in the 3D studio as
 * soon as the form opens, so the listing starts with honest photos of its true condition.
 */
export function PhotoManager({ ids, onChange, inv, autoPhotograph }: { ids: string[]; onChange: (ids: string[]) => void; inv?: InventoryItem; autoPhotograph?: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // the latest photo list, so a slow studio shoot doesn't drop photos added in the meantime
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const room = MAX_PHOTOS - ids.length;

  const addFiles = async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith('image/')).slice(0, room);
    if (!list.length) return;
    setBusy(`Adding ${list.length} photo${list.length > 1 ? 's' : ''}…`);
    const added: string[] = [];
    for (const f of list) {
      try {
        const blob = await processImage(f);
        const id = nextId('ph');
        await savePhoto(id, blob);
        added.push(id);
      } catch {
        toast('Couldn’t read one of those images', f.name, 'error');
      }
    }
    setBusy(null);
    onChange([...ids, ...added]);
  };

  const photograph = async () => {
    if (!inv) return;
    const base = truthPhoto(inv, 'hero');
    if (base.kind !== 'render') {
      toast('Nothing to photograph', 'There’s no item to take a picture of.', 'info');
      return;
    }
    setBusy('Setting up the lighting and taking photos…');
    try {
      const angles: Angle[] = ['hero', 'front', 'side', 'back', 'detail'].slice(0, Math.min(5, room)) as Angle[];
      const { angle: _a, ...spec } = base.spec; // eslint-disable-line @typescript-eslint/no-unused-vars
      const blobs = await renderAngles({ ...spec, style: 'home', size: 1100, unit: spec.unit }, angles);
      if (!alive.current) return; // the form was closed while the studio was busy
      const added: string[] = [];
      for (const b of blobs.slice(0, Math.max(0, MAX_PHOTOS - idsRef.current.length))) {
        const id = nextId('ph');
        await savePhoto(id, b);
        added.push(id);
      }
      onChange([...idsRef.current, ...added]);
      toast(`${added.length} photos added`, 'Photos show your item exactly as it is: honest photos mean fewer returns.', 'success');
    } catch {
      toast('3D photos aren’t available in this browser', 'Upload your own photos instead.', 'error');
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  // photograph an inventory item once, when the form first opens with no photos
  const autoDone = useRef(false);
  useEffect(() => {
    if (!autoPhotograph || autoDone.current || !inv || idsRef.current.length > 0) return;
    autoDone.current = true;
    void photograph();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPhotograph, inv]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= ids.length || from === to) return;
    const next = [...ids];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };
  const remove = (i: number) => {
    const id = ids[i];
    const next = ids.filter((_, k) => k !== i);
    onChange(next);
    if (!referenced(id)) void deletePhoto(id);
  };

  return (
    <div>
      <div
        className={cx('rounded-2xl border-2 border-dashed p-4 transition', dropActive ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line')}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDropActive(true);
          }
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            setDropActive(false);
            void addFiles(e.dataTransfer.files);
          }
        }}
      >
        {ids.length > 0 && (
          <ul className="mb-4 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6" aria-label="Photos (drag to reorder; the first one is the cover)">
            {ids.map((id, i) => (
              <li
                key={id}
                draggable
                onDragStart={(e) => {
                  setDragIdx(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(i));
                }}
                onDragOver={(e) => {
                  if (dragIdx === null) return;
                  e.preventDefault();
                  setOverIdx(i);
                }}
                onDrop={(e) => {
                  if (dragIdx === null) return;
                  e.preventDefault();
                  move(dragIdx, i);
                  setDragIdx(null);
                  setOverIdx(null);
                }}
                onDragEnd={() => (setDragIdx(null), setOverIdx(null))}
                className={cx(
                  'group relative cursor-grab overflow-hidden rounded-xl border-2 bg-surface active:cursor-grabbing',
                  overIdx === i && dragIdx !== i ? 'border-bb-teal' : 'border-transparent',
                  dragIdx === i && 'opacity-40',
                )}
              >
                <ItemImage desc={{ kind: 'upload', id }} alt={`Photo ${i + 1}`} className="aspect-square w-full" />
                {i === 0 && <span className="badge absolute top-1.5 left-1.5 bg-bb-teal-600 text-white">Cover</span>}
                <GripVertical size={16} className="absolute top-1.5 right-1.5 text-white opacity-0 drop-shadow transition group-hover:opacity-100" aria-hidden />
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-gradient-to-t from-black/70 to-transparent p-1 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                  <button
                    type="button"
                    className="rounded p-1 text-white hover:bg-white/20 disabled:opacity-30"
                    onClick={() => move(i, i - 1)}
                    disabled={i === 0}
                    aria-label={`Move photo ${i + 1} left`}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  {i !== 0 && (
                    <button type="button" className="rounded p-1 text-white hover:bg-white/20" onClick={() => move(i, 0)} aria-label={`Make photo ${i + 1} the cover`} title="Make cover">
                      <Star size={15} />
                    </button>
                  )}
                  <button type="button" className="rounded p-1 text-white hover:bg-white/20" onClick={() => remove(i)} aria-label={`Delete photo ${i + 1}`}>
                    <Trash2 size={15} />
                  </button>
                  <button
                    type="button"
                    className="rounded p-1 text-white hover:bg-white/20 disabled:opacity-30"
                    onClick={() => move(i, i + 1)}
                    disabled={i === ids.length - 1}
                    aria-label={`Move photo ${i + 1} right`}
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          {busy ? (
            <div className="flex items-center gap-2 text-sm font-medium text-fg-2" role="status">
              <Loader2 size={18} className="animate-spin text-bb-teal" /> {busy}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap justify-center gap-2">
                {inv && (
                  <button type="button" className="btn-primary btn-sm" onClick={photograph} disabled={room <= 0}>
                    <Camera size={15} /> Photograph your item
                  </button>
                )}
                <button type="button" className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()} disabled={room <= 0}>
                  <ImagePlus size={15} /> Upload photos
                </button>
              </div>
              <p className="text-xs text-fg-3">
                {ids.length}/{MAX_PHOTOS} photos · drag files here · drag thumbnails to reorder · the first photo is your cover. Photos are kept in this browser only.
              </p>
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
    </div>
  );
}
