import { useState } from 'react';
import { TextInput } from '../ui/controls';

/** The payment methods the team quotes most. Anything else can be typed under "Other". */
export const PAYMENT_METHODS = ['Cash / NPSB Bank Transfer', 'Amex Platinum', 'Amex Gold', 'bKash', 'Offline Card'];

const OTHER = '__other__';

/** A list to pick from, with a box for anything that is not on it. */
export function PaymentSelect({ id, value, onValue }: { id: string; value: string; onValue: (value: string) => void }) {
  const listed = PAYMENT_METHODS.includes(value);
  const [typing, setTyping] = useState(!listed && value !== '');
  const showBox = typing || (!listed && value !== '');
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <select
        id={id}
        className="field sm:max-w-64"
        value={showBox ? OTHER : value}
        onChange={(event) => {
          if (event.target.value === OTHER) {
            setTyping(true);
            onValue('');
          } else {
            setTyping(false);
            onValue(event.target.value);
          }
        }}
      >
        {value === '' && !showBox && <option value="">Choose how the customer pays</option>}
        {PAYMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
        <option value={OTHER}>Other, type it in</option>
      </select>
      {showBox && (
        <TextInput aria-label="Payment method, typed in" placeholder="For example EMI" value={value} onValue={onValue} />
      )}
    </div>
  );
}
