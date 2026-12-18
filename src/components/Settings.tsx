import { useApp } from '../state/AppState';
import { CURRENCIES } from '../lib/currencyFormatter';
import { DEFAULT_SETTINGS } from '../lib/quotationFactory';
import { CommissionUnlock } from './CommissionUnlock';
import { useDraftActions } from './drafts/DraftActions';
import { PaymentSelect } from './form/PaymentSelect';
import { BoldStyleControl } from './preview/BoldStyleControl';
import { Button, Checkbox, Field, NumberInput } from './ui/controls';
import { Dialog } from './ui/Dialog';

export function Settings({ onClose }: { onClose: () => void }) {
  const { settings, changeSettings, recents, clearRecents, notify } = useApp();
  const { loadSample } = useDraftActions();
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
          <p className="mb-2 text-sm text-muted">Pick where you paste quotations most. WhatsApp shows *text* in bold, most other apps show **text** in bold.</p>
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
            <Field label="Payment method">
              {({ id }) => (
                <PaymentSelect id={id} value={settings.defaultPaymentDescription} onValue={(defaultPaymentDescription) => changeSettings({ defaultPaymentDescription })} />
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

        <section className="space-y-2">
          <h3 className="font-semibold">Discount</h3>
          <div className="max-w-48">
            <Field label="Starting discount %" hint="New fares start with this.">
              {({ id, describedBy }) => (
                <NumberInput decimals id={id} aria-describedby={describedBy} value={settings.defaultDiscountPercent} onValue={(value) => changeSettings({ defaultDiscountPercent: value ?? 0 })} />
              )}
            </Field>
          </div>
        </section>

        <CommissionUnlock />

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
          <h3 className="font-semibold">Try it out</h3>
          <p className="mb-2 text-sm text-muted">Fills the form with an example trip, to see how everything works.</p>
          <Button size="sm" onClick={async () => { if (await loadSample()) onClose(); }}>Load Example Quotation</Button>
        </section>

        <section>
          <h3 className="font-semibold">Where your work is kept</h3>
          <p className="text-sm text-muted">
            Drafts and settings stay on this computer, in this browser. Colleagues do not see them. Screenshots and pasted text never leave this computer.
            Clearing the browser history can delete drafts, so use Save to File for the ones that matter.
          </p>
        </section>
      </div>
    </Dialog>
  );
}
