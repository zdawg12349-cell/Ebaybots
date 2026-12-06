import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { bootEngine } from './sim/engine';
import { flushPending, requestPersistentStorage } from './lib/persist';
import { Logo } from './ui/layout/Logo';
import { useGame, setSpeed, warp } from './store/game';

// Dev-only test hooks (stripped from production builds).
if (import.meta.env.DEV) Object.assign(window, { __bb: { useGame, setSpeed, warp } });

function Splash({ msg, error }: { msg: string; error?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-surface px-6 text-center">
      <Logo size={44} />
      {error ? (
        <div className="max-w-md space-y-3">
          <p className="font-semibold text-bb-red">BotBay couldn’t start.</p>
          <p className="text-sm text-fg-2">{error}</p>
          <button className="btn-primary" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      ) : (
        <>
          <div className="h-1.5 w-56 overflow-hidden rounded-full bg-surface-3">
            <div className="h-full w-1/3 animate-[slideBar_1.1s_ease-in-out_infinite] rounded-full bg-bb-teal-600" />
          </div>
          <p className="text-sm text-fg-2" aria-live="polite">
            {msg}
          </p>
          <p className="text-xs text-fg-3">Simulation only: every user is a bot and all money is fake.</p>
        </>
      )}
    </div>
  );
}

function Boot() {
  const [msg, setMsg] = useState('Starting BotBay…');
  const [ready, setReady] = useState<null | React.ComponentType>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const appP = import('./App');
        await bootEngine((m) => alive && setMsg(m));
        // keep the save safe from the browser clearing space on small-disk devices
        void requestPersistentStorage();
        const { App } = await appP;
        if (alive) setReady(() => App);
      } catch (e) {
        console.error(e);
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    const onHide = () => flushPending();
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushPending());
    return () => {
      alive = false;
      window.removeEventListener('pagehide', onHide);
    };
  }, []);
  if (ready) {
    const App = ready;
    return <App />;
  }
  return <Splash msg={msg} error={error} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boot />
  </StrictMode>,
);
