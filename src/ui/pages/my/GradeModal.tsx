import { useState } from 'react';
import { Award } from 'lucide-react';
import { useGame, toast } from '../../../store/game';
import { CONDITION_LABEL } from '../../../catalog';
import type { InventoryItem } from '../../../store/types';
import { GRADER, GRADE_SPEED_LABEL, gradeMult, gradeName, gradeOdds, gradeTag, gradingFee, rawValue, sendForGrading, type GradeSpeed } from '../../../sell/grading';
import { Modal } from '../../components/ui';
import { money, cx } from '../../format';

/** Send an inventory item to the grader: pick a speed, see the fee and the odds. */
export function GradeModal({ inv, onClose }: { inv: InventoryItem | null; onClose: () => void }) {
  const wallet = useGame((s) => s.wallet);
  const [speed, setSpeed] = useState<GradeSpeed>('standard');
  const [err, setErr] = useState('');
  if (!inv) return null;
  const raw = rawValue(inv);
  const fee = gradingFee(raw, speed);
  const odds = gradeOdds(inv.condition);
  const total = odds.reduce((a, [, w]) => a + w, 0);
  const capped = inv.broken ? 1.5 : inv.missing.length ? 6 : 10;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Send to ${GRADER.name}`}
      size="md"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            data-testid="grade-send"
            onClick={() => {
              const r = sendForGrading(inv.id, speed);
              if (!r.ok) return setErr(r.error ?? 'Couldn’t send it');
              toast('Sent for grading', `${inv.title} · back in about ${speed === 'express' ? '5' : '30'} minutes`, 'success');
              onClose();
            }}
          >
            <Award size={15} /> Pay {money(fee)} and send
          </button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-fg-2">
          The grader checks <strong className="text-fg">{inv.title}</strong>, seals it in a case and gives it a grade from 1 to 10 with a certificate number. Graded items sell for more, and more still
          with a high grade, but a low grade can make it worth less. Fees aren’t refunded.
        </p>
        <fieldset className="grid gap-2 sm:grid-cols-2" data-testid="grade-speed">
          <legend className="mb-1 text-xs font-semibold text-fg-3">Service</legend>
          {(['standard', 'express'] as GradeSpeed[]).map((s) => (
            <label key={s} className={cx('card flex cursor-pointer items-center justify-between gap-2 p-3', speed === s && 'ring-2 ring-bb-teal')}>
              <span className="flex items-center gap-2">
                <input type="radio" name="grade-speed" checked={speed === s} onChange={() => setSpeed(s)} />
                {GRADE_SPEED_LABEL[s]}
              </span>
              <strong>{money(gradingFee(raw, s))}</strong>
            </label>
          ))}
        </fieldset>
        <div>
          <div className="mb-1 text-xs font-semibold text-fg-3">
            Likely grades for “{CONDITION_LABEL[inv.condition]}” (worth {money(raw)} ungraded)
          </div>
          <table className="w-full text-left text-xs" data-testid="grade-odds">
            <thead className="text-fg-3">
              <tr>
                <th className="py-1 font-medium">Grade</th>
                <th className="py-1 font-medium">Chance</th>
                <th className="py-1 text-right font-medium">Worth about</th>
              </tr>
            </thead>
            <tbody>
              {odds.map(([score, w]) => {
                const s = Math.min(score, capped);
                return (
                  <tr key={score} className="border-t border-line">
                    <td className="py-1">
                      {gradeTag(s)} · {gradeName(s)}
                    </td>
                    <td className="py-1 tabular-nums">{Math.round((w / total) * 100)}%</td>
                    <td className={cx('py-1 text-right tabular-nums', gradeMult(s, inv.condition) >= 1 ? 'text-bb-green' : 'text-bb-red')}>{money(raw * gradeMult(s, inv.condition))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {capped < 10 && <p className="mt-1 text-xs text-bb-red">{inv.broken ? 'It doesn’t work, so it can’t grade above 1.5.' : 'It’s missing pieces, so it can’t grade above 6.'}</p>}
        </div>
        <p className="rounded-xl bg-surface-2 p-3 text-xs text-fg-2">
          Selling fees still apply when you sell it, so grading pays off on valuable items in great shape and is a gamble on cheap ones. A fake comes back ungraded. You have {money(wallet)}.
        </p>
        {err && <p className="text-sm font-semibold text-bb-red">{err}</p>}
      </div>
    </Modal>
  );
}
