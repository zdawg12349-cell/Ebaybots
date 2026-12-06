import { useState } from 'react';
import { Flag } from 'lucide-react';
import type { Listing } from '../../../sim/types';
import { reportListing } from '../../../sim/actions';
import { Modal } from '../../components/ui';

export const REPORT_REASONS = [
  'Counterfeit or replica item',
  'Too good to be true / likely scam',
  'Photos stolen or not of the actual item',
  'Misleading title or condition',
  'Seller asks to pay or talk off BotBay',
  'Prohibited or offensive item',
];

export function ReportModal({ L, open, onClose }: { L: Listing; open: boolean; onClose: () => void }) {
  const [reason, setReason] = useState(REPORT_REASONS[1]);
  const [err, setErr] = useState('');
  const submit = () => {
    const r = reportListing(L, reason);
    if (!r.ok) return setErr(r.error ?? 'Could not submit.');
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Report this listing"
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-danger" onClick={submit}>
            <Flag size={15} /> Submit report
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-fg-2">
        Reports are reviewed by BotBay’s Trust &amp; Safety bots. If the listing turns out to be a scam it’s removed. Reports that find no problem count against you, and too many pause reporting for a
        day.
      </p>
      <fieldset className="space-y-1">
        <legend className="sr-only">Reason</legend>
        {REPORT_REASONS.map((r) => (
          <label key={r} className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm hover:bg-surface-2">
            <input type="radio" name="reason" className="accent-bb-red" checked={reason === r} onChange={() => setReason(r)} />
            {r}
          </label>
        ))}
      </fieldset>
      {err && <p className="mt-2 text-sm text-bb-red">{err}</p>}
    </Modal>
  );
}
