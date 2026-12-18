import { X } from 'lucide-react';
import { useState } from 'react';
import { searchAirlines } from '../../lib/airlineLookup';
import { resolveAirlines } from '../../lib/quotationFormatter';
import { useApp } from '../../state/AppState';
import { patch } from '../../state/quotationActions';
import { Combobox } from '../ui/Combobox';
import { Field } from '../ui/controls';

/** Airline names printed under the route. Left empty, the names come from the flights. */
export function AirlineSelector() {
  const { quotation, update, recents } = useApp();
  const [text, setText] = useState('');
  const { airlines } = quotation;
  const fromFlights = airlines.length === 0 ? resolveAirlines(quotation) : [];

  const add = (name: string) => {
    const names = name.split(',').map((part) => part.trim()).filter(Boolean);
    const known = new Set(airlines.map((airline) => airline.toLowerCase()));
    const fresh = names.filter((item) => !known.has(item.toLowerCase()));
    if (fresh.length > 0) update(patch({ airlines: [...airlines, ...fresh] }));
    setText('');
  };

  return (
    <Field
      label="Airlines"
      hint={fromFlights.length > 0 ? `Using the airlines on your flights: ${fromFlights.join(', ')}` : undefined}
    >
      {({ id, describedBy }) => (
        <div className="space-y-2">
          <Combobox
            id={id}
            aria-describedby={describedBy}
            listLabel="Airlines"
            placeholder={airlines.length > 0 ? 'Add another airline' : 'US Bangla Airlines'}
            value={text}
            onValue={setText}
            search={(query) => searchAirlines(query, recents.airlines)
              .filter((name) => !airlines.includes(name))
              .map((name) => ({ key: name, label: name, detail: !query && recents.airlines.includes(name) ? 'Used before' : undefined }))}
            onPick={(option) => add(option.label)}
            onCommit={add}
            onBlur={() => add(text)}
          />
          {airlines.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {airlines.map((name) => (
                <li key={name} className="flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 py-0.5 pl-2.5 pr-1 text-sm font-medium text-brand-800">
                  {name}
                  <button
                    type="button"
                    aria-label={`Remove ${name}`}
                    className="rounded p-1 hover:bg-brand-100"
                    onClick={() => update(patch({ airlines: airlines.filter((item) => item !== name) }))}
                  >
                    <X aria-hidden className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Field>
  );
}
