import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  PackageOpen,
  Volume2,
  VolumeX,
  FastForward,
  Flashlight,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Crosshair,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Boxes,
  Undo2,
  Star,
  Tag,
  Truck,
  Keyboard,
  RefreshCcw,
  ShieldCheck,
  Package,
  Check,
  Camera,
} from 'lucide-react';
import { useGame, nextId, toast } from '../../store/game';
import { savePhoto, deletePhoto } from '../../lib/persist';
import { addInspectionShot } from '../../sim/actions';
import { processImage } from './sell/PhotoManager';
import { useNow } from '../../store/clock';
import { getItem, CONDITION_LABEL } from '../../catalog';
import { getBot } from '../../bots/botGen';
import { markUnboxed, keepPurchase, unboxVerdict } from '../../inventory/inventory';
import { canOpenCase } from '../../returns/cases';
import { SCAM_LABEL } from '../../sim/types';
import { renderSupported } from '../../render/renderCore';
import { UnboxDirector, type DirectorState } from '../../unboxing3d/director';
import { truthPhoto } from '../../images/photos';
import { purchaseCover } from '../purchasePhoto';
import { ItemImage } from '../components/ItemImage';
import { Breadcrumbs, EmptyState, Kbd, Modal, Spinner } from '../components/ui';
import { useTitle } from '../hooks';
import { money, cx, timeLeft } from '../format';

const UnboxStage = lazy(() => import('../../unboxing3d/UnboxStage'));

const PKG_LABEL: Record<string, string> = {
  box: 'Corrugated box',
  shoebox_in_box: 'Shoebox inside a shipping box',
  flat_box: 'Flat box',
  bubble_mailer: 'Bubble mailer',
  padded_mailer: 'Padded mailer',
  tube: 'Mailing tube',
  crate: 'Crate',
};
const FILLER_LABEL: Record<string, string> = {
  paper: 'crumpled paper',
  bubble: 'bubble wrap',
  peanuts: 'packing peanuts',
  none: 'no filler',
};

export default function UnboxPage() {
  const { id } = useParams();
  const p = useGame((s) => s.purchases.find((x) => x.id === id));
  const now = useNow(1000);
  useTitle(p ? `Unbox: ${p.title}` : 'Unbox');
  if (!p)
    return (
      <EmptyState
        page
        icon={<PackageOpen size={26} />}
        title="Package not found"
        body="It may have been from a game you reset."
        action={
          <Link to="/my/purchases" className="btn-primary">
            Your purchases
          </Link>
        }
      />
    );
  if (p.status === 'auth_failed' || p.status === 'cancelled')
    return (
      <EmptyState
        page
        icon={<ShieldCheck size={26} />}
        title={p.status === 'auth_failed' ? 'This item failed authentication' : 'This order was cancelled'}
        body={p.status === 'auth_failed' ? 'It never left the authentication center, so there’s nothing to unbox. You were refunded.' : 'There’s nothing to unbox.'}
        action={
          <Link to={`/order/${p.id}`} className="btn-secondary">
            Order details
          </Link>
        }
      />
    );
  if (p.status !== 'delivered') {
    const left = p.timeline.delivered - now;
    return (
      <EmptyState
        page
        icon={<Truck size={26} />}
        title="Your package hasn’t arrived yet"
        body={
          <>
            It’s on its way
            {left > 0 ? (
              <>
                {' '}
                and should arrive in about <strong className="tabular-nums">{timeLeft(left)}</strong>
              </>
            ) : null}
            . You can unbox it as soon as it’s delivered.
          </>
        }
        action={
          <Link to={`/order/${p.id}`} className="btn-primary">
            Track package
          </Link>
        }
      />
    );
  }
  return <Unboxer key={p.id} id={p.id} />;
}

function Unboxer({ id }: { id: string }) {
  const nav = useNavigate();
  const p = useGame((s) => s.purchases.find((x) => x.id === id))!;
  const settings = useGame((s) => s.settings);
  const caseObj = useGame((s) => (p.caseId ? s.cases.find((c) => c.id === p.caseId) : undefined));
  const [replay, setReplay] = useState(0);
  const [director, setDirector] = useState<UnboxDirector | null>(null);
  const [ds, setDs] = useState<DirectorState | null>(null);
  const [revealed, setRevealed] = useState(p.unboxed);
  const [lost, setLost] = useState(false);
  const [help, setHelp] = useState(false);
  const [buildError, setBuildError] = useState(false);
  const stageRef = useRef<HTMLElement>(null);
  const supported = useMemo(() => renderSupported(), []);
  const startSkipped = (settings.skipUnboxing || p.unboxed) && replay === 0;
  const verdict = unboxVerdict(p);
  const seller = getBot(p.sellerId);

  // build the scene (in an effect so StrictMode double-mounts dispose cleanly)
  useEffect(() => {
    if (!supported) return;
    let d: UnboxDirector | null = null;
    // let the page paint its loading state before the (synchronous) model build
    const t = setTimeout(() => {
      try {
        const st = useGame.getState();
        d = new UnboxDirector(st.purchases.find((x) => x.id === id)!, {
          quality: st.settings.quality,
          reducedMotion: st.settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches,
          toName: st.profile.displayName || st.profile.username,
          onReveal: () => {
            markUnboxed(id);
            setRevealed(true);
            const fresh = useGame.getState().purchases.find((x) => x.id === id)!;
            d?.celebrate(unboxVerdict(fresh).tone);
          },
        });
        setDirector(d);
      } catch (e) {
        console.warn('[unbox] could not build the scene', e);
        setBuildError(true);
      }
    }, 30);
    return () => {
      clearTimeout(t);
      d?.dispose();
      setDirector(null);
      setDs(null);
    };
  }, [id, replay, supported]);

  useEffect(() => (director ? director.subscribe(setDs) : undefined), [director]);

  // screenshots of the inspection, kept with the purchase as evidence for a return
  const [flash, setFlash] = useState(false);
  const shots = p.shots?.length ?? 0;
  const screenshot = useCallback(async () => {
    const blob = await director?.capture?.();
    if (!blob) return toast('Couldn’t take a screenshot', 'Your browser didn’t give us the picture. Try again.', 'error');
    setFlash(true);
    window.setTimeout(() => setFlash(false), 180);
    try {
      const id = nextId('ev');
      await savePhoto(id, await processImage(blob));
      const dropped = addInspectionShot(p.id, id);
      if (dropped) void deletePhoto(dropped);
      toast('Screenshot saved', 'If something’s wrong, attach it when you report a problem or return the item.', 'success', `/return/${p.id}`);
    } catch {
      toast('Couldn’t save the screenshot', undefined, 'error');
    }
  }, [director, p.id]);

  const toggleMute = useCallback(() => {
    useGame.setState((s) => {
      s.settings.muted = !s.settings.muted;
    });
  }, []);

  // keyboard: Space/Enter next step · F flashlight · T turntable · R reset · +/- zoom · S skip · M mute · P screenshot
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || !director) return;
      const st = director.state;
      const k = e.key.toLowerCase();
      if ((k === ' ' || k === 'enter') && !st.inspecting) {
        if (t && t.tagName === 'BUTTON' && k === 'enter') return;
        e.preventDefault();
        void director.advance();
      } else if (k === 'f' && st.inspecting) director.toggleFlashlight();
      else if (k === 't' && st.inspecting) director.toggleSpin();
      else if (k === 'r') director.resetView();
      else if (k === '+' || k === '=') director.zoom(1);
      else if (k === '-') director.zoom(-1);
      else if (k === 's' && !st.inspecting) void director.skip();
      else if (k === 'm') toggleMute();
      else if (k === 'p' && st.inspecting) void screenshot();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [director, toggleMute, screenshot]);

  const step = ds && ds.index < ds.steps.length ? ds.steps[ds.index] : null;
  const pkg = director?.spec;
  const dims = pkg ? (pkg.kind === 'flat_box' || pkg.kind.endsWith('mailer') ? [pkg.outer[0], pkg.outer[1], pkg.outer[2]] : pkg.outer) : null;

  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: 'My BotBay', to: '/my' }, { label: 'Purchases', to: '/my/purchases' }, { label: 'Order', to: `/order/${p.id}` }, { label: 'Unbox' }]} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold tracking-wide text-bb-teal uppercase">📦 Your package has arrived</div>
          <h1 className="line-clamp-2 text-2xl font-black tracking-tight sm:text-3xl">{p.title}</h1>
          <p className="text-sm text-fg-3">
            From {seller?.handle ?? 'a seller'} · listed as {CONDITION_LABEL[p.condition]} · you paid {money(p.price + p.shipping)}
          </p>
        </div>
        <button className="btn-ghost btn-sm" onClick={() => setHelp(true)}>
          <Keyboard size={15} /> Controls
        </button>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── the stage ── */}
        <section
          ref={stageRef}
          className="relative isolate scroll-mt-24 overflow-hidden rounded-2xl bg-[#1c2028] text-white shadow-lg"
          style={{ height: 'clamp(420px, 70vh, 740px)' }}
          aria-label="Unboxing"
        >
          {!supported || lost || buildError ? (
            <FallbackUnbox onReveal={() => (markUnboxed(p.id), setRevealed(true))} revealed={revealed} p={p} reason={lost ? 'lost' : buildError ? 'error' : 'unsupported'} />
          ) : (
            <>
              {director && (
                <Suspense fallback={null}>
                  <UnboxStage director={director} quality={settings.quality} startSkipped={startSkipped} onContextLost={() => setLost(true)} />
                </Suspense>
              )}
              {/* camera-shutter flash when a screenshot is taken */}
              <div className={cx('pointer-events-none absolute inset-0 bg-white transition-opacity duration-150', flash && !settings.reducedMotion ? 'opacity-60' : 'opacity-0')} aria-hidden />
              {!ds && (
                <div className="absolute inset-0 grid place-items-center">
                  <div className="flex flex-col items-center gap-3 text-white/80">
                    <Spinner size={28} />
                    <span className="text-sm">Bringing your package to the table…</span>
                  </div>
                </div>
              )}

              {/* top bar */}
              {ds && (
                <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 sm:p-4">
                  <ol className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1" aria-label={`Unboxing: step ${Math.min(ds.index + 1, ds.steps.length + 1)} of ${ds.steps.length + 1}`}>
                    {[...ds.steps.map((s) => s.cta.replace(/\s*\(.*\)$/, '')), 'Inspect'].map((label, i) => {
                      const done = i < ds.index;
                      const cur = i === ds.index;
                      return (
                        <li
                          key={i}
                          title={label}
                          aria-current={cur ? 'step' : undefined}
                          className={cx(
                            'flex h-6 items-center justify-center rounded-full text-[11px] font-semibold backdrop-blur transition-all',
                            cur ? 'bg-white px-2.5 text-bb-ink' : done ? 'w-6 bg-bb-teal-600 text-white' : 'w-6 bg-white/12 text-white/70',
                          )}
                        >
                          {done ? (
                            <>
                              <Check size={12} strokeWidth={3} aria-hidden />
                              <span className="sr-only">{label} (done)</span>
                            </>
                          ) : cur ? (
                            `${i + 1}. ${label}`
                          ) : (
                            <>
                              <span aria-hidden>{i + 1}</span>
                              <span className="sr-only">{label}</span>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  <div className="pointer-events-auto flex shrink-0 gap-1.5">
                    <StageBtn label={settings.muted ? 'Unmute sounds (M)' : 'Mute sounds (M)'} onClick={toggleMute} pressed={settings.muted}>
                      {settings.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                    </StageBtn>
                    {!ds.inspecting && (
                      <StageBtn label="Skip to the inspection (S)" onClick={() => void director?.skip()}>
                        <FastForward size={17} /> <span className="hidden text-xs font-semibold sm:inline">Skip</span>
                      </StageBtn>
                    )}
                  </div>
                </div>
              )}

              {/* call to action */}
              {ds && !ds.inspecting && (
                <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-gradient-to-t from-black/55 to-transparent p-5 pt-14">
                  <button className="btn-primary btn-lg min-w-56 shadow-xl" onClick={() => void director?.advance()} disabled={ds.busy} autoFocus>
                    {ds.busy ? <Spinner size={16} /> : <PackageOpen size={18} />}
                    {step ? step.cta : 'Revealing…'}
                  </button>
                  <div className="text-xs text-white/70" aria-live="polite">
                    {ds.busy ? '…' : step ? `${step.hint} · or click the package` : ''}
                  </div>
                </div>
              )}

              {/* inspection toolbar */}
              {ds?.inspecting && (
                <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-1.5 p-3 sm:p-4">
                  <div className="flex items-center gap-1.5 rounded-2xl bg-black/45 p-1.5 backdrop-blur">
                    <StageBtn label="Flashlight (F)" onClick={() => director?.toggleFlashlight()} pressed={ds.flashlight}>
                      <Flashlight size={17} /> <span className="text-xs font-semibold">Flashlight</span>
                    </StageBtn>
                    <StageBtn label="Spin the turntable (T)" onClick={() => director?.toggleSpin()} pressed={ds.spin}>
                      <RotateCw size={17} className={ds.spin && !settings.reducedMotion ? 'animate-[spin_4s_linear_infinite]' : ''} />
                    </StageBtn>
                    <StageBtn label="Zoom in (+)" onClick={() => director?.zoom(1)}>
                      <ZoomIn size={17} />
                    </StageBtn>
                    <StageBtn label="Zoom out (−)" onClick={() => director?.zoom(-1)}>
                      <ZoomOut size={17} />
                    </StageBtn>
                    <StageBtn label="Reset the view (R)" onClick={() => director?.resetView()}>
                      <Crosshair size={17} />
                    </StageBtn>
                    <StageBtn label="Take a screenshot (P)" onClick={() => void screenshot()}>
                      <Camera size={17} />
                      {shots > 0 && <span className="text-xs font-semibold tabular-nums">{shots}</span>}
                    </StageBtn>
                  </div>
                  <p className="w-full text-center text-[11px] text-white/65">
                    {ds.flashlight ? 'Move the light over the surface to spot scratches and scuffs.' : 'Drag to look around · scroll or pinch to zoom.'}
                  </p>
                </div>
              )}
            </>
          )}
        </section>

        {/* ── side panel ── */}
        <aside className="min-w-0 space-y-4">
          {revealed ? (
            <Verdict
              p={p}
              verdict={verdict}
              caseStatus={caseObj?.status}
              missing={director?.missing ?? p.truth.missing}
              accessories={director?.accessories.map((a) => a.name) ?? []}
              onReplay={() => {
                setReplay((r) => r + 1);
                stageRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                });
              }}
              onKeep={() => keepPurchase(p.id)}
              onReturn={() => nav(`/return/${p.id}`)}
            />
          ) : (
            <section className="card space-y-3 p-5">
              <h2 className="text-lg font-bold">What’s in the box?</h2>
              <div className="flex gap-3">
                <ItemImage desc={purchaseCover(p)} alt="" className="h-16 w-16 shrink-0 rounded-lg" localOnly />
                <div className="min-w-0 text-sm">
                  <div className="line-clamp-2 font-semibold">{p.title}</div>
                  <div className="text-fg-3">Listed as {CONDITION_LABEL[p.condition]}</div>
                </div>
              </div>
              {pkg && dims && (
                <div className="flex items-start gap-2 rounded-xl bg-surface-2 p-3 text-sm">
                  <Package size={16} className="mt-0.5 shrink-0 text-fg-3" />
                  <div>
                    <div className="font-semibold">{PKG_LABEL[pkg.kind] ?? 'Package'}</div>
                    <div className="text-fg-3">
                      {dims.map((d) => Math.round(d)).join(' × ')} cm · {FILLER_LABEL[pkg.filler]}
                      {pkg.reused && ' · reused box'}
                      {pkg.crushed && ' · crushed corner'}
                      {pkg.retail && ' · retail box inside'}
                    </div>
                  </div>
                </div>
              )}
              <ul className="space-y-1.5 text-sm text-fg-2">
                <li>• Open it step by step, or press Skip.</li>
                <li>• Then inspect it on the turntable. Use the flashlight to catch scratches the photos didn’t show.</li>
                <li>• Keep it, or open a return if it isn’t as described.</li>
              </ul>
            </section>
          )}
        </aside>
      </div>

      <Modal open={help} onClose={() => setHelp(false)} title="Unboxing controls" size="sm">
        <ul className="divide-y divide-line text-sm">
          {(
            [
              ['Space / Enter', 'Next step'],
              ['S', 'Skip to the inspection'],
              ['F', 'Flashlight (while inspecting)'],
              ['T', 'Spin the turntable on/off'],
              ['+ / −', 'Zoom'],
              ['R', 'Reset the view'],
              ['M', 'Mute or unmute'],
              ['Drag', 'Look around'],
            ] as const
          ).map(([k, d]) => (
            <li key={k} className="flex items-center justify-between py-2">
              <span className="text-fg-2">{d}</span>
              <Kbd>{k}</Kbd>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function StageBtn({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cx(
        'inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-xl px-2 text-white transition focus-visible:outline-2 focus-visible:outline-white',
        pressed ? 'bg-white/30' : 'bg-white/12 hover:bg-white/22',
      )}
    >
      {children}
    </button>
  );
}

type Verdict = ReturnType<typeof unboxVerdict>;

function Verdict({
  p,
  verdict,
  caseStatus,
  missing,
  accessories,
  onReplay,
  onKeep,
  onReturn,
}: {
  p: ReturnType<typeof useGame.getState>['purchases'][number];
  verdict: Verdict;
  caseStatus?: string;
  missing: string[];
  accessories: string[];
  onReplay: () => void;
  onKeep: () => void;
  onReturn: () => void;
}) {
  const t = p.truth;
  const actual = getItem(t.wrongItemId ?? p.itemId);
  const tone = verdict.tone;
  const Icon = tone === 'good' ? CheckCircle2 : tone === 'warn' ? AlertTriangle : XCircle;
  const undisclosed = missing.filter((m) => !p.disclosed.includes(m));
  const returnable = canOpenCase(p);
  return (
    <>
      <section
        className={cx(
          'rounded-2xl border p-5',
          tone === 'good'
            ? 'border-bb-green/30 bg-green-50 dark:bg-green-500/10'
            : tone === 'warn'
              ? 'border-amber-400/40 bg-amber-50 dark:bg-amber-500/10'
              : 'border-bb-red/30 bg-red-50 dark:bg-red-500/10',
        )}
        aria-live="polite"
      >
        <div className="flex items-start gap-3">
          <Icon size={26} className={cx('shrink-0', tone === 'good' ? 'text-bb-green' : tone === 'warn' ? 'text-amber-600' : 'text-bb-red')} />
          <div>
            <h2 className="text-lg leading-tight font-black">{verdict.title}</h2>
            <p className="mt-1 text-sm text-fg-2">{verdict.body}</p>
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h3 className="mb-3 font-bold">What you received</h3>
        <div className="mb-3 flex gap-3">
          <ItemImage desc={truthPhoto(p)} alt="What you actually received" className="h-16 w-16 shrink-0 rounded-lg" localOnly />
          <div className="min-w-0 text-sm">
            <div className="line-clamp-2 font-semibold">
              {t.scam === 'bricks' ? 'A box of bricks' : t.scam === 'empty' ? 'Nothing (empty box)' : t.scam === 'printout' ? `A printed photo of a ${actual.model}` : actual.name}
            </div>
            {t.scam && <div className="text-xs font-semibold text-bb-red">{SCAM_LABEL[t.scam]}</div>}
          </div>
        </div>
        <dl className="space-y-1.5 text-sm">
          <Row k="Listed as" v={CONDITION_LABEL[p.condition]} />
          <Row k="Actual condition" v={t.scam === 'bricks' || t.scam === 'empty' || t.scam === 'printout' ? '—' : CONDITION_LABEL[t.condition]} bad={t.condition !== p.condition && !t.scam} />
          {t.wrongItemId && <Row k="Model" v={actual.name} bad />}
          {!t.scam && <Row k="Powers on" v={t.broken ? 'No' : 'Yes'} bad={t.broken && p.condition !== 'PARTS'} />}
          {p.passedAuth && <Row k="Authenticity" v="Verified ✓" />}
          {accessories.length > 0 && <Row k="In the box" v={accessories.join(', ')} />}
          {missing.length > 0 && <Row k="Missing" v={missing.join(', ') + (undisclosed.length ? '' : ' (disclosed)')} bad={undisclosed.length > 0} />}
        </dl>
      </section>

      <section className="card space-y-2 p-5">
        {p.invId ? (
          <>
            <div className="flex items-center gap-2 text-sm font-semibold text-bb-green">
              <CheckCircle2 size={16} /> It’s in your inventory
            </div>
            <Link to={`/sell/inventory/${p.invId}`} className="btn-primary w-full">
              <Tag size={16} /> Sell it
            </Link>
            <Link to="/my/inventory" className="btn-secondary w-full">
              <Boxes size={16} /> View inventory
            </Link>
          </>
        ) : p.caseId ? (
          <Link to={`/case/${p.caseId}`} className="btn-secondary w-full">
            <Undo2 size={16} /> View your return {caseStatus ? `(${caseStatus.replace(/_/g, ' ')})` : ''}
          </Link>
        ) : (
          <>
            <button className={cx('w-full', tone === 'good' ? 'btn-primary' : 'btn-secondary')} onClick={onKeep}>
              <CheckCircle2 size={16} /> Keep it
            </button>
            {returnable && (
              <button className={cx('w-full', tone === 'good' ? 'btn-ghost' : 'btn-danger')} onClick={onReturn}>
                <Undo2 size={16} /> Return it
              </button>
            )}
            <p className="text-xs text-fg-3">
              {tone === 'good' ? 'Keeping it adds it to your inventory so you can use or resell it.' : 'Not as described? The BotBay Money Back Guarantee covers you if the seller won’t help.'}
            </p>
          </>
        )}
        {!p.feedbackLeft && (
          <Link to={`/my/feedback?leave=${p.id}`} className="btn-ghost w-full">
            <Star size={16} /> Leave feedback
          </Link>
        )}
        <button className="btn-ghost w-full" onClick={onReplay}>
          <RefreshCcw size={16} /> Unbox it again
        </button>
      </section>
    </>
  );
}

function Row({ k, v, bad }: { k: string; v: string; bad?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-fg-3">{k}</dt>
      <dd className={cx('text-right font-medium', bad && 'text-bb-red')}>{v}</dd>
    </div>
  );
}

/** No WebGL: a simple 2D unboxing with the same verdict. */
function FallbackUnbox({
  p,
  revealed,
  onReveal,
  reason,
}: {
  p: ReturnType<typeof useGame.getState>['purchases'][number];
  revealed: boolean;
  onReveal: () => void;
  reason: 'lost' | 'unsupported' | 'error';
}) {
  const [opening, setOpening] = useState(false);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-5 p-6 text-center">
      {revealed ? (
        <ItemImage desc={truthPhoto(p)} alt="What you received" className="h-64 w-64 rounded-2xl" localOnly />
      ) : (
        <div className={cx('grid h-48 w-48 place-items-center rounded-2xl bg-[#c49a6c] text-7xl shadow-2xl transition duration-700', opening && 'scale-110 rotate-3 opacity-0')} aria-hidden>
          📦
        </div>
      )}
      <p className="max-w-sm text-sm text-white/75">
        {reason === 'lost'
          ? 'The 3D view stopped (the graphics context was lost). Here’s a simple view instead.'
          : reason === 'error'
            ? 'The 3D scene couldn’t be built for this item. Here’s a simple view instead.'
            : '3D isn’t available in this browser, so here’s a simple unboxing.'}
      </p>
      {!revealed && (
        <button
          className="btn-primary btn-lg"
          onClick={() => {
            setOpening(true);
            setTimeout(onReveal, 700);
          }}
        >
          <PackageOpen size={18} /> Open it
        </button>
      )}
    </div>
  );
}
