import { LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { useState } from 'react';
import { useApp } from '../state/AppState';
import { LOCKED_LIST, lockCommissions, unlockCommissions, useCommissionList } from '../state/commissionStore';
import { Button, Field } from './ui/controls';

/** Opens the locked airline commission list on this computer, for whoever shares quotations. */
export function CommissionUnlock() {
  const { notify } = useApp();
  const list = useCommissionList();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);

  if (!LOCKED_LIST) return null;

  const open = async () => {
    setBusy(true);
    const opened = await unlockCommissions(password);
    setBusy(false);
    setWrong(!opened);
    if (opened) {
      setPassword('');
      notify('success', 'Commission list opened. The fare box now shows the margin.');
    }
  };

  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 font-semibold">
        {list ? <LockKeyholeOpen aria-hidden className="size-4 text-good" /> : <LockKeyhole aria-hidden className="size-4 text-muted" />}
        Commission list, for quotation sharers
      </h3>
      {list ? (
        <>
          <p className="text-sm text-muted">
            Open on this computer: {list.rows.length} airlines. The fare box shows supplier payable and margin. Customers never see them.
          </p>
          <Button size="sm" onClick={() => { lockCommissions(); notify('info', 'Commission list locked on this computer.'); }}>Lock It Again</Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">Type the team password to see margins in the fare box. You only need to do this once on each computer.</p>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (password && !busy) void open();
            }}
          >
            <Field label="Team password" className="min-w-0 flex-1 basis-56" error={wrong ? 'That password did not open the list.' : undefined}>
              {({ id, describedBy }) => (
                <input
                  id={id}
                  type="password"
                  autoComplete="off"
                  aria-describedby={describedBy}
                  aria-invalid={wrong}
                  className="field"
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setWrong(false); }}
                />
              )}
            </Field>
            <Button type="submit" tone="primary" disabled={!password || busy}>{busy ? 'Opening' : 'Open'}</Button>
          </form>
        </>
      )}
    </section>
  );
}
