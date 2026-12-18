import { AIRPORTS, type Airport } from '../../data/airports';
import { findAirport, fold, searchAirports } from '../../lib/airportLookup';
import { useApp } from '../../state/AppState';
import { Combobox } from '../ui/Combobox';
import { Field, TextInput } from '../ui/controls';

interface Place {
  city: string;
  code: string;
}

/** The airport a typed name can only mean, or undefined when there is a choice to make. */
function onlyMatch(text: string): Airport | undefined {
  const byCode = /^[a-z]{3}$/i.test(text.trim()) ? findAirport(text) : undefined;
  if (byCode) return byCode;
  const named = AIRPORTS.filter((airport) => fold(airport.city) === fold(text));
  return named.length === 1 ? named[0] : undefined;
}

/** City and airport code. Suggestions fill both, and either can be typed by hand. */
export function AirportInput({ label, value, onValue, cityId }: {
  label: string; value: Place; onValue: (place: Place) => void; cityId?: string;
}) {
  const { recents } = useApp();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
      <Field label={`${label} city or airport`}>
        {({ id }) => (
          <Combobox
            id={cityId ?? id}
            listLabel="Airports"
            placeholder="Dhaka or DAC"
            value={value.city}
            search={(query) => searchAirports(query, recents.airports).map((airport) => ({
              key: airport.code,
              label: `${airport.city} (${airport.code})`,
              detail: [airport.name, airport.country].filter(Boolean).join(', '),
              airport,
            }))}
            onPick={({ airport }) => onValue({ city: airport.city, code: airport.code })}
            onValue={(city) => {
              // A code that came with the old name must not stay beside a new one.
              const belonged = findAirport(value.code)?.city === value.city;
              onValue({ city, code: belonged ? '' : value.code });
            }}
            onBlur={() => {
              const match = value.code ? undefined : onlyMatch(value.city);
              if (match) onValue({ city: match.city, code: match.code });
            }}
          />
        )}
      </Field>
      <Field label="Code">
        {({ id }) => (
          <TextInput
            id={id}
            maxLength={3}
            placeholder="DAC"
            className="uppercase placeholder:normal-case"
            value={value.code}
            onValue={(text) => {
              const code = text.toUpperCase().replace(/[^A-Z]/g, '');
              const known = code.length === 3 && !value.city.trim() ? findAirport(code) : undefined;
              onValue({ city: known?.city ?? value.city, code });
            }}
          />
        )}
      </Field>
    </div>
  );
}
