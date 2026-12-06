import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { User, Palette, Volume2, Box, Image as ImageIcon, Gauge, Store, Lock, Database, AlertTriangle, Download, Upload } from 'lucide-react';
import { useGame, setSpeed, warp, toast } from '../../../store/game';
import { CITIES, cityLabel } from '../../../bots/locations';
import { forgetSavedDetails } from '../../../checkout/checkout';
import { wipeEverything, flushPending, allPhotos, putPhotos, requestPersistentStorage } from '../../../lib/persist';
import { useLive } from '../../../store/live';
import { signSave } from '../../../lib/sign';
import type { Settings } from '../../../store/types';
import { Toggle, Field, Modal } from '../../components/ui';
import { MyAvatar } from '../../components/Avatar';
import { cx } from '../../format';
import { TabHeader } from './MyBotBay';

const US_CITIES = CITIES.filter((c) => c.cc === 'US').sort((a, b) => cityLabel(a).localeCompare(cityLabel(b)));
const SPEEDS = [1, 2, 5, 10, 30];

function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  useGame.setState((s) => {
    s.settings[k] = v;
  });
}

function Card({ id, icon: I, title, children }: { id: string; icon: typeof User; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-28 p-5 sm:p-6">
      <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
        <I size={18} className="text-bb-teal" /> {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const settings = useGame((s) => s.settings);
  const profile = useGame((s) => s.profile);
  const saved = useGame((s) => s.checkout.saved);
  const verified = useGame((s) => s.checkout.verifiedEmails.length);
  const speed = useGame((s) => s.clock.speed);
  const loc = useLocation();
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [hue, setHue] = useState(profile.avatarHue);
  const [uErr, setUErr] = useState('');
  const [wipeOpen, setWipeOpen] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (loc.hash) setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 100);
  }, [loc.hash]);

  const saveProfile = () => {
    const u = username.trim();
    if (!/^[A-Za-z0-9_.-]{3,20}$/.test(u)) return setUErr('3–20 letters, numbers, dots, dashes or underscores.');
    useGame.setState((s) => {
      s.profile.username = u;
      s.profile.displayName = u;
      s.profile.bio = bio.trim().slice(0, 200);
      s.profile.avatarHue = hue;
    });
    toast('Profile saved', undefined, 'success');
  };

  const [busy, setBusy] = useState<'' | 'export' | 'import'>('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
  }, []);

  const exportSave = async () => {
    setBusy('export');
    try {
      // Saved checkout details (Autofill) are never written to a file; a restore never reads them either
      const state = { ...useGame.getState(), checkout: { saved: null, verifiedEmails: [], askedToSave: false } };
      // every photo too: listing photos, 3D studio shots and inspection screenshots
      const photos = await Promise.all((await allPhotos()).map(async ([id, blob]) => [id, blob.type, await blobToBase64(blob)] as [string, string, string]));
      const live = { sales: useLive.getState().sales, version: useLive.getState().version };
      const sig = signSave(`${JSON.stringify(state)}|${JSON.stringify(live)}`);
      const data = JSON.stringify({ app: 'botbay', v: 3, exportedAt: Date.now(), state, live, photos, sig });
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `botbay-save-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Backup downloaded', `Everything, including ${photos.length} photo${photos.length === 1 ? '' : 's'}. Keep the file somewhere safe.`, 'success');
    } catch (e) {
      toast('Couldn’t make a backup', e instanceof Error ? e.message : undefined, 'error');
    } finally {
      setBusy('');
    }
  };

  const importSave = async (f: File) => {
    setBusy('import');
    try {
      const parsed = JSON.parse(await f.text());
      if (parsed?.app !== 'botbay' || !parsed.state?.profile || !Array.isArray(parsed.state.ledger)) throw new Error('Not a BotBay save file.');
      if (!backupIsGenuine(parsed)) throw new Error('This backup file has been changed since BotBay saved it, so it can’t be restored.');
      // Never import saved card details from a file
      parsed.state.checkout = { saved: null, verifiedEmails: [], askedToSave: false };
      if (Array.isArray(parsed.photos)) {
        const list: [string, Blob][] = [];
        for (const p of parsed.photos) {
          if (!Array.isArray(p) || typeof p[0] !== 'string' || typeof p[2] !== 'string') continue;
          const type = typeof p[1] === 'string' && /^image\/[a-z+.-]+$/.test(p[1]) ? p[1] : 'image/jpeg';
          list.push([p[0], base64ToBlob(p[2], type)]);
        }
        await putPhotos(list);
      }
      useGame.setState(() => parsed.state, true);
      if (parsed.live && typeof parsed.live.sales === 'object') useLive.setState({ sales: parsed.live.sales, version: Number(parsed.live.version) || 0 });
      flushPending();
      toast('Save imported', 'Reloading…', 'success');
      setTimeout(() => location.reload(), 600);
    } catch (e) {
      toast('Couldn’t import that file', e instanceof Error ? e.message : undefined, 'error');
      setBusy('');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <TabHeader title="Settings" sub="Everything is stored only in this browser." />

      <Card id="profile" icon={User} title="Profile">
        <div className="flex items-center gap-4">
          <MyAvatar size={64} />
          <div className="flex-1">
            <label className="label" htmlFor="set-hue">
              Avatar color
            </label>
            <input id="set-hue" type="range" min={0} max={359} value={hue} onChange={(e) => setHue(Number(e.target.value))} className="w-full accent-bb-teal" />
          </div>
        </div>
        <Field label="Username" htmlFor="set-user" error={uErr}>
          <input id="set-user" className={cx('input', uErr && 'input-error')} value={username} onChange={(e) => (setUsername(e.target.value), setUErr(''))} maxLength={20} />
        </Field>
        <Field label="Bio" htmlFor="set-bio" hint={`${bio.length}/200`}>
          <textarea
            id="set-bio"
            className="input min-h-20"
            value={bio}
            maxLength={200}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Collector of vintage cameras and questionable sneakers."
          />
        </Field>
        <Field label="Home city (used for shipping distance and “near me”)" htmlFor="set-city">
          <select
            id="set-city"
            className="input"
            value={profile.home.label}
            onChange={(e) => {
              const c = US_CITIES.find((x) => cityLabel(x) === e.target.value);
              if (c)
                useGame.setState((s) => {
                  s.profile.home = { lat: c.lat, lon: c.lon, label: cityLabel(c) };
                });
            }}
          >
            {!US_CITIES.some((c) => cityLabel(c) === profile.home.label) && <option>{profile.home.label}</option>}
            {US_CITIES.map((c) => (
              <option key={cityLabel(c)}>{cityLabel(c)}</option>
            ))}
          </select>
        </Field>
        <div className="flex justify-end">
          <button className="btn-primary" onClick={saveProfile}>
            Save profile
          </button>
        </div>
      </Card>

      <Card id="appearance" icon={Palette} title="Appearance & accessibility">
        <fieldset>
          <legend className="label">Theme</legend>
          <div className="flex gap-2">
            {(['light', 'dark', 'system'] as const).map((t) => (
              <button key={t} className={cx('chip capitalize', settings.theme === t && 'chip-on')} aria-pressed={settings.theme === t} onClick={() => setSetting('theme', t)}>
                {t}
              </button>
            ))}
          </div>
        </fieldset>
        <Toggle
          id="set-motion"
          checked={settings.reducedMotion}
          onChange={(v) => setSetting('reducedMotion', v)}
          label="Reduce motion"
          description="Turns off confetti, pulsing and most animations."
        />
      </Card>

      <Card id="sound" icon={Volume2} title="Sound">
        <Toggle id="set-mute" checked={settings.muted} onChange={(v) => setSetting('muted', v)} label="Mute all sounds" description="Unboxing sound effects (tape, cardboard, packing peanuts)." />
      </Card>

      <Card id="unboxing" icon={Box} title="3D & unboxing">
        <Toggle id="set-skip" checked={settings.skipUnboxing} onChange={(v) => setSetting('skipUnboxing', v)} label="Skip the unboxing animation" description="Jump straight to inspecting the item." />
        <fieldset>
          <legend className="label">3D quality</legend>
          <div className="flex gap-2">
            {(['high', 'balanced'] as const).map((q) => (
              <button key={q} className={cx('chip capitalize', settings.quality === q && 'chip-on')} aria-pressed={settings.quality === q} onClick={() => setSetting('quality', q)}>
                {q}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-fg-3">Balanced uses fewer shadows and lower resolution: smoother on older devices.</p>
        </fieldset>
      </Card>

      <Card id="photos" icon={ImageIcon} title="Product photos">
        <fieldset>
          <legend className="label">Stock photo source</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['web', 'Real photos when available', 'Stock photos come from Wikimedia Commons (free licenses, credited). Falls back to 3D renders.'],
                ['render', '3D studio renders only', 'No network requests for images. Every photo is rendered on your device.'],
              ] as const
            ).map(([v, l, d]) => (
              <button
                key={v}
                onClick={() => setSetting('photoSource', v)}
                aria-pressed={settings.photoSource === v}
                className={cx('rounded-xl border-2 p-3 text-left transition', settings.photoSource === v ? 'border-bb-teal bg-bb-teal-50 dark:bg-bb-teal/10' : 'border-line hover:border-fg-3')}
              >
                <div className="text-sm font-semibold">{l}</div>
                <div className="text-xs text-fg-3">{d}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-fg-3">Seller photos of individual items are always 3D renders of that exact unit, wear and all.</p>
        </fieldset>
      </Card>

      <Card id="clock" icon={Gauge} title="Simulation clock">
        <fieldset>
          <legend className="label">Speed</legend>
          <div className="flex flex-wrap gap-2">
            {SPEEDS.map((x) => (
              <button key={x} className={cx('chip', speed === x && 'chip-on')} aria-pressed={speed === x} onClick={() => setSpeed(x)}>
                {x}×
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-fg-3">At 1×, shipping takes 2–15 real minutes and auctions end in real time. Faster speeds make everything happen sooner.</p>
        </fieldset>
        <div>
          <div className="label">Skip ahead</div>
          <div className="flex flex-wrap gap-2">
            {[
              ['+1 min', 60_000],
              ['+5 min', 300_000],
              ['+30 min', 1_800_000],
              ['+3 hours', 10_800_000],
            ].map(([l, ms]) => (
              <button
                key={l as string}
                className="btn-secondary btn-sm"
                onClick={() => (warp(ms as number), toast(`Skipped ahead ${(l as string).slice(1)}`, 'Bots, auctions and shipping caught up.', 'info'))}
              >
                {l as string}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card id="selling" icon={Store} title="Selling">
        <Toggle
          id="set-vacation"
          checked={settings.vacation}
          onChange={(v) => setSetting('vacation', v)}
          label="Vacation mode"
          description="Hides your listings from buyers and pauses new offers. Handling-time clocks don’t run while you’re away."
        />
        <Toggle
          id="set-autoship"
          checked={settings.autoShip}
          onChange={(v) => setSetting('autoShip', v)}
          label="Auto-ship sold items"
          description="Buy the label and ship automatically right after a sale (label cost still applies)."
        />
      </Card>

      <Card id="privacy" icon={Lock} title="Privacy & saved checkout details">
        <div className="rounded-xl bg-surface-2 p-4 text-sm">
          {saved ? (
            <>
              <div className="font-semibold">Saved for Autofill</div>
              <div className="text-fg-2">
                {saved.address.first} {saved.address.last}, {saved.address.street}, {saved.address.city} {saved.address.region} {saved.address.zip}
              </div>
              <div className="text-fg-2">
                {saved.cardBrand} •••• {saved.cardLast4} · exp {saved.expiry}
              </div>
            </>
          ) : (
            <div className="text-fg-2">No checkout details are saved.</div>
          )}
          <div className="mt-1 text-xs text-fg-3">
            {verified} verified email address{verified === 1 ? '' : 'es'}. The full card number and security code are never stored.
          </div>
        </div>
        <button
          className="btn-danger"
          disabled={!saved && !verified}
          onClick={() => {
            forgetSavedDetails();
            toast('Saved details forgotten', 'Your address, card and verified emails were removed from this browser.', 'success');
          }}
        >
          Forget saved details
        </button>
        <p className="text-xs text-fg-3">
          BotBay makes no analytics or tracking requests. The only network requests are optional stock-photo lookups on Wikimedia Commons (turn them off above). Checkout pages never make any.
        </p>
      </Card>

      <Card id="data" icon={Database} title="Your data">
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary btn-sm" onClick={exportSave} disabled={!!busy}>
            <Download size={14} /> {busy === 'export' ? 'Preparing backup…' : 'Download a backup'}
          </button>
          <button className="btn-secondary btn-sm" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            <Upload size={14} /> {busy === 'import' ? 'Restoring…' : 'Restore from backup'}
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && importSave(e.target.files[0])} />
        </div>
        <div className="space-y-1.5 text-sm text-fg-2">
          <p>
            <strong className="text-fg">Everything saves automatically</strong> as you play: your money, purchases, listings, drafts, messages, photos and settings. It’s kept in this browser on this
            device, and it stays when BotBay updates.
          </p>
          <p>A backup file holds all of it, photos included, so you can move your game to another browser or device.</p>
          {persisted === true && <p className="text-bb-green">✓ This browser has agreed to keep your save even when the device is low on space.</p>}
          {persisted === false && (
            <p>
              Tip: bookmark BotBay or install it as an app so the browser never clears your save to free up space.{' '}
              <button className="link" onClick={async () => setPersisted(await requestPersistentStorage())}>
                Ask the browser to keep it
              </button>
            </p>
          )}
          <p className="text-fg-3">Clearing your browser’s site data for BotBay erases the save, so download a backup first.</p>
        </div>
        <div className="rounded-xl border-2 border-red-200 p-4 dark:border-red-500/30">
          <div className="flex items-center gap-2 font-semibold text-bb-red">
            <AlertTriangle size={16} /> Start over
          </div>
          <p className="mt-1 text-sm text-fg-2">Erase your balance, purchases, listings, messages and photos, and start a brand-new game.</p>
          <button className="btn-danger btn-sm mt-3" onClick={() => setWipeOpen(true)}>
            Erase everything
          </button>
        </div>
      </Card>

      <Modal
        open={wipeOpen}
        onClose={() => setWipeOpen(false)}
        title="Erase everything?"
        size="sm"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setWipeOpen(false)}>
              Cancel
            </button>
            <button
              className="btn-danger"
              disabled={wipeText.trim().toUpperCase() !== 'ERASE'}
              onClick={async () => {
                await wipeEverything();
                try {
                  localStorage.removeItem('botbay-theme');
                } catch {
                  /* ignore */
                }
                location.href = import.meta.env.BASE_URL;
              }}
            >
              Erase and restart
            </button>
          </>
        }
      >
        <p className="text-sm text-fg-2">
          This can’t be undone. Type <strong>ERASE</strong> to confirm.
        </p>
        <input className="input mt-3" value={wipeText} onChange={(e) => setWipeText(e.target.value)} data-autofocus aria-label="Type ERASE to confirm" />
      </Modal>
    </div>
  );
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/**
 * Was this backup written by BotBay and left unchanged? Current backups carry a signature;
 * older ones (made before signatures) are accepted only if their balance matches their
 * transaction history.
 */
function backupIsGenuine(parsed: { v?: number; sig?: string; state: { wallet: number; ledger: { amount: number }[] }; live?: unknown }): boolean {
  if ((parsed.v ?? 1) >= 3) return typeof parsed.sig === 'string' && parsed.sig === signSave(`${JSON.stringify(parsed.state)}|${JSON.stringify(parsed.live)}`);
  const ledger = parsed.state.ledger;
  if (ledger.length >= 600) return false; // too long to check: the oldest entries were trimmed
  const sum = Math.round(ledger.reduce((a, l) => a + (Number(l.amount) || 0), 0) * 100) / 100;
  return Math.abs(sum - Number(parsed.state.wallet)) < 0.011;
}
