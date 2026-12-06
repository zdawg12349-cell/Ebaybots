import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { verifyCode } from '../../checkout/checkout';
import { CodeInput } from './CodeInput';
import { Modal } from './ui';
import { maskEmail } from '../format';

/** The simulated 5-digit email code step of checkout. Any 5 digits work; nothing is sent. */
const RESEND_S = 30;

export function VerifyEmailModal({ open, email, onCancel, onVerified }: { open: boolean; email: string; onCancel: () => void; onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [checking, setChecking] = useState(false);
  const [cool, setCool] = useState(RESEND_S);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!open) return;
    setCode('');
    setErr('');
    setChecking(false);
    setCool(RESEND_S);
  }, [open]);
  useEffect(() => {
    if (!open || cool <= 0) return;
    const t = setTimeout(() => setCool((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [open, cool]);
  const check = (c = code) => {
    if (checking) return;
    if (!verifyCode(c)) return setErr('Enter all 5 digits.');
    setChecking(true);
    setTimeout(() => {
      setChecking(false);
      onVerified();
    }, 650);
  };
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Verify your email"
      size="sm"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={code.length !== 5 || checking} onClick={() => check()}>
            {checking ? 'Verifying…' : 'Verify'}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-bb-teal-50 text-bb-teal dark:bg-bb-teal/15">
          <Mail size={22} />
        </div>
        <p className="text-sm text-fg-2">
          Enter the 5-digit code we sent to <strong className="text-fg">{maskEmail(email.trim())}</strong>.
        </p>
        <CodeInput key={nonce} onChange={(c) => (setCode(c), setErr(''))} onComplete={(c) => check(c)} invalid={!!err} disabled={checking} />
        {err && (
          <p className="text-xs font-semibold text-bb-red" role="alert">
            {err}
          </p>
        )}
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-fg-3">Simulation: no email is actually sent. Any 5 digits will work.</p>
        <div className="text-sm">
          {cool > 0 ? (
            <span className="text-fg-3">Resend code in 0:{String(cool).padStart(2, '0')}</span>
          ) : (
            <button
              type="button"
              className="link"
              onClick={() => {
                setCool(RESEND_S);
                setNonce((n) => n + 1);
                setCode('');
                setErr('');
              }}
            >
              Resend code
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
