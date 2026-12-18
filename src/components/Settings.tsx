import { useApp } from '../state/AppState';
import { CURRENCIES } from '../lib/currencyFormatter';
import { DEFAULT_SETTINGS } from '../lib/quotationFactory';
import { BoldStyleControl } from './preview/BoldStyleControl';
import { Button, Checkbox, Field, NumberInput, TextInput } from './ui/controls';
import { Dialog } from './ui/Dialog';

export function Settings({ onClose }: { onClose: () => void }) {
  const { settings, changeSettings, recents, clearRecents, notify } = useApp();
  const remembered = recents.airlines.length + recents.airports.length;
  return (
    <Dialog
      title="Settings"
      onClose={onClose}
      footer={(
        <>
          <Button onClick={() => { changeSettings(DEFAULT_SETTINGS); notify('info', 'Settings are back to the defaults.'); }}>Use defaults</Button>
          <Button tone="primary" onClick={onClose}>Done</Button>
        </>
      )}
    >
      <div className="space-y-6">
        <section>
          <h3 className="mb-1 font-semibold">Bold text in quotations</h3>
          <p className="mb-2 text-sm text-muted">Markdown uses two asterisks. WhatsApp turns text bold with one asterisk on each side.</p>
          <BoldStyleControl />
        </section>

        <section className="space-y-4">
          <div>
            <h3 className="font-semibold">New quotations start with</h3>
            <p className="text-sm text-muted">Changes here do not touch the quotation that is open.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <Field label="Currency">
              {({ id }) => (
                <select id={id} className="field" value={settings.defaultCurrency} onChange={(event) => changeSettings({ defaultCurrency: event.target.value })}>
                  {CURRENCIES.map((code) => <option key={code}>{code}</option>)}
                </select>
              )}
            </Field>
            <Field label="Payment description">
              {({ id }) => (
                <TextInput id={id} value={settings.defaultPaymentDescription} onValue={(defaultPaymentDescription) => changeSettings({ defaultPaymentDescription })} />
              )}
            </Field>
          </div>
          <Checkbox checked={settings.availabilityNoteOn} onChange={(availabilityNoteOn) => changeSettings({ availabilityNoteOn })}>
            Include the price availability note
          </Checkbox>
          <Field label="Price availability note">
            {({ id }) => (
              <textarea id={id} rows={2} className="field" value={settings.availabilityNoteText} onChange={(event) => changeSettings({ availabilityNoteText: event.target.value })} />
            )}
          </Field>
        </section>

        <section className="space-y-4">
          <div>
            <h3 className="font-semibold">Working out prices from base fare and tax</h3>
            <p className="text-sm text-muted">The margin on the form is measured against the net discount, the most that can be given.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Starting discount %">
              {({ id }) => (
                <NumberInput decimals id={id} value={settings.defaultDiscountPercent} onValue={(value) => changeSettings({ defaultDiscountPercent: value ?? 0 })} />
              )}
            </Field>
            <Field label="Net discount %">
              {({ id }) => (
                <NumberInput decimals id={id} value={settings.netDiscountPercent} onValue={(value) => changeSettings({ netDiscountPercent: value ?? 0 })} />
              )}
            </Field>
            <Field label="AIT %">
              {({ id }) => (
                <NumberInput decimals id={id} value={settings.aitPercent} onValue={(value) => changeSettings({ aitPercent: value ?? 0 })} />
              )}
            </Field>
          </div>
        </section>

        <section>
          <h3 className="font-semibold">Remembered names</h3>
          <p className="mb-2 text-sm text-muted">
            {remembered === 0
              ? 'Airlines and airports you use are suggested next time. None are remembered yet.'
              : `${recents.airlines.length} ${recents.airlines.length === 1 ? 'airline' : 'airlines'} and ${recents.airports.length} added ${recents.airports.length === 1 ? 'airport' : 'airports'} are suggested while you type.`}
          </p>
          <Button size="sm" disabled={remembered === 0} onClick={() => { clearRecents(); notify('success', 'Remembered names cleared.'); }}>Clear remembered names</Button>
        </section>

        <section>
          <h3 className="font-semibold">Where your data is kept</h3>
          <p className="text-sm text-muted">
            Everyone uses the same application, but drafts and settings stay in each person's own browser. Nothing is synced between computers.
            Screenshots are read on this computer and are never uploaded. Clearing this browser's site data deletes your drafts, so export the ones you want to keep.
          </p>
        </section>
      </div>
    </Dialog>
  );
}
