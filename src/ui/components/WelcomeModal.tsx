import { useState } from 'react';
import { Bot, Gavel, PackageOpen, ShieldAlert, Shirt, Wallet } from 'lucide-react';
import { useGame } from '../../store/game';
import { CITIES, cityLabel } from '../../bots/locations';
import { Modal } from './ui';
import { Logo } from '../layout/Logo';
import { CLOSET_COUNT, seedCloset } from '../../inventory/inventory';

const US = CITIES.filter((c) => c.cc === 'US');

export function WelcomeModal() {
  const onboarded = useGame((s) => s.onboarded);
  const profile = useGame((s) => s.profile);
  const [name, setName] = useState(profile.username === 'you' ? `flipper_${Math.floor(1000 + Math.random() * 9000)}` : profile.username);
  const [city, setCity] = useState(US.findIndex((c) => c.name === 'Chicago'));
  const [err, setErr] = useState('');
  if (onboarded) return null;
  const finish = () => {
    const u = name.trim();
    if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(u)) {
      setErr('3–20 characters: letters, numbers, dot, dash or underscore.');
      return;
    }
    const c = US[city] ?? US[0];
    useGame.setState((s) => {
      s.profile.username = u;
      s.profile.displayName = u;
      s.profile.home = { lat: c.lat, lon: c.lon, label: cityLabel(c) };
      s.onboarded = true;
    });
    seedCloset();
  };
  return (
    <Modal open onClose={() => {}} hideClose size="lg">
      <div className="space-y-5">
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          <Logo size={38} />
          <h1 className="text-2xl font-black tracking-tight">Welcome to BotBay</h1>
          <p className="max-w-md text-sm text-fg-2">
            A full online marketplace where <strong>every other buyer and seller is a bot</strong>. Start with a simulated $1,000 and see how far you can flip it.
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {[
            [Wallet, 'Fake money only', 'You start with $1,000 of pretend cash. Nothing real is ever charged.'],
            [Gavel, 'Bid, haggle, buy', 'Auctions with proxy bids and snipers, Best Offers, Buy It Now.'],
            [PackageOpen, 'Unbox in 3D', 'Packages arrive in minutes. Open them and inspect what you really got.'],
            [ShieldAlert, 'Watch for scams', 'Some sellers lie. Read the signs, use the Guarantee, report fakes.'],
          ].map(([I, t, b]) => {
            const Icon = I as typeof Bot;
            return (
              <li key={t as string} className="flex gap-3 rounded-2xl bg-surface-2 p-3">
                <Icon size={20} className="mt-0.5 shrink-0 text-bb-teal" aria-hidden />
                <span>
                  <span className="block text-sm font-bold">{t as string}</span>
                  <span className="block text-xs text-fg-2">{b as string}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="wel-name">
              Pick a username
            </label>
            <input id="wel-name" data-autofocus className={`input ${err ? 'input-error' : ''}`} value={name} onChange={(e) => (setName(e.target.value), setErr(''))} maxLength={20} />
            {err && <p className="mt-1 text-xs text-bb-red">{err}</p>}
          </div>
          <div>
            <label className="label" htmlFor="wel-city">
              Your (pretend) home city
            </label>
            <select id="wel-city" className="input" value={city} onChange={(e) => setCity(Number(e.target.value))}>
              {US.map((c, i) => (
                <option key={c.name + c.region} value={i}>
                  {cityLabel(c)}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-fg-3">Used for shipping distances. Don’t enter real info anywhere in BotBay.</p>
          </div>
        </div>
        <p className="flex items-start gap-2 rounded-2xl border border-dashed border-line p-3 text-xs text-fg-2">
          <Shirt size={16} className="mt-0.5 shrink-0 text-bb-violet" aria-hidden />
          <span>
            We’ve also found <strong>{CLOSET_COUNT} things in your closet</strong>. They’ll be waiting in your inventory, so you can list your first item right away.
          </span>
        </p>
        <button className="btn-primary btn-lg w-full" onClick={finish}>
          Start trading
        </button>
      </div>
    </Modal>
  );
}
