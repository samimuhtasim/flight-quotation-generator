import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useContext } from 'react';
import { today } from '../../lib/browser';
import { createId } from '../../lib/quotationFactory';
import { journeyNumbers } from '../../ocr/applyReview';
import {
  addReviewSegment, moveReviewSegment, removeReviewSegment, setSegmentDirection, setSegmentField, setSegmentJourney, weekdayProblem, withYear,
} from '../../ocr/reviewModel';
import { hasYear } from '../../ocr/tokens';
import type { ReviewModel, ReviewSegment, SegmentFieldKey } from '../../types/ocr';
import type { Direction, JourneyStart, TripType } from '../../types/quotation';
import { TRIP_LABELS } from '../form/TripConfiguration';
import { Button, IconButton, Notice, Section } from '../ui/controls';
import { ConfidenceBadge, FieldDetails, FieldInput, needsAttention, ReviewFieldControl, SourceContext, type FieldKind } from './ReviewFieldControl';

type Change = (change: (model: ReviewModel) => ReviewModel) => void;

/** Field, label, kind and grid classes. */
type FieldSpec = [SegmentFieldKey, string, FieldKind, string];

const FLIGHT_FIELDS: FieldSpec[] = [['airline', 'Airline', 'text', ''], ['flightNumber', 'Flight number', 'text', '']];

const ENDS: { heading: string; fields: FieldSpec[] }[] = [
  {
    heading: 'From',
    fields: [
      ['originCity', 'City', 'text', '@sm:col-span-2'], ['originCode', 'Code', 'code', ''],
      ['departureDate', 'Departs', 'date', ''], ['departureTime', 'Time', 'time', ''], ['departureTerminal', 'Terminal', 'text', 'col-span-2 @sm:col-span-1'],
    ],
  },
  {
    heading: 'To',
    fields: [
      ['destinationCity', 'City', 'text', '@sm:col-span-2'], ['destinationCode', 'Code', 'code', ''],
      ['arrivalDate', 'Lands', 'date', ''], ['arrivalTime', 'Time', 'time', ''], ['arrivalTerminal', 'Terminal', 'text', 'col-span-2 @sm:col-span-1'],
    ],
  },
];

/** Multi city: the numbered flight of the quotation this one is printed under. */
interface Journey { number: number; previous: number | null }

function JourneySelect({ segment, title, journey, change }: { segment: ReviewSegment; title: string; journey: Journey; change: Change }) {
  if (journey.previous === null) return <span className="text-[13px] text-muted">Flight 1 in the quotation</span>;
  const joins = journey.number === journey.previous;
  return (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      <span className="sr-only">Where {title} goes in the quotation</span>
      <select
        className="field h-8 w-auto text-sm"
        value={joins ? 'same' : 'new'}
        onChange={(event) => change((model) => setSegmentJourney(model, segment.id, event.target.value as JourneyStart))}
      >
        <option value="same">Part of Flight {journey.previous} (connection)</option>
        <option value="new">Starts Flight {journey.previous + 1}</option>
      </select>
    </label>
  );
}

function FlightCard({ segment, index, last, change, journey }: {
  segment: ReviewSegment; index: number; last: boolean; change: Change; journey: Journey | null;
}) {
  const problem = weekdayProblem(segment);
  const { fields } = segment;
  const place = (end: 'origin' | 'destination') => fields[`${end}Code`].value ?? fields[`${end}City`].value;
  const route = [place('origin'), place('destination')].every(Boolean) ? `: ${place('origin')} to ${place('destination')}` : '';
  const title = `Flight ${index + 1}${route}`;
  const { active } = useContext(SourceContext);
  const bind = (key: SegmentFieldKey) => ({
    fieldId: `${segment.id}-${key}`,
    field: fields[key],
    onValue: (value: string | null) => change((model) => setSegmentField(model, segment.id, key, value ?? '')),
  });
  const control = ([key, label, kind, className]: FieldSpec) => (
    <FieldInput key={key} compact label={label} kind={kind} className={className} {...bind(key)} />
  );
  // One full width list reads better than notes squeezed under narrow fields.
  const details = [
    ...ENDS.flatMap((end) => end.fields.map(([key, label, kind]): [SegmentFieldKey, string, FieldKind] => [key, `${end.heading}, ${label.toLowerCase()}`, kind])),
    ...FLIGHT_FIELDS.map(([key, label, kind]): [SegmentFieldKey, string, FieldKind] => [key, label, kind]),
  ].filter(([key]) => needsAttention(fields[key]) || active?.fieldId === `${segment.id}-${key}`);
  return (
    <li className="@container rounded-xl border border-line bg-sunken">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-1.5 pl-3 pr-1.5">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h3>
        {journey ? <JourneySelect segment={segment} title={title} journey={journey} change={change} /> : (
          <label className="flex items-center gap-2 text-[13px] text-muted">
            <ConfidenceBadge confidence={segment.directionConfidence} compact={segment.directionConfidence === 'high'} />
            <span className="sr-only">Direction of {title}</span>
            <select
              className="field h-8 w-auto text-sm"
              value={segment.direction}
              onChange={(event) => change((model) => setSegmentDirection(model, segment.id, event.target.value as Direction))}
            >
              <option value="departure">Departure flight</option>
              <option value="return">Return flight</option>
            </select>
          </label>
        )}
        <div className="flex">
          <IconButton icon={ArrowUp} label={`Move ${title} up`} disabled={index === 0} onClick={() => change((model) => moveReviewSegment(model, segment.id, -1))} />
          <IconButton icon={ArrowDown} label={`Move ${title} down`} disabled={last} onClick={() => change((model) => moveReviewSegment(model, segment.id, 1))} />
          <IconButton danger icon={Trash2} label={`Remove ${title}`} onClick={() => change((model) => removeReviewSegment(model, segment.id))} />
        </div>
      </header>
      <div className="space-y-4 p-3">
        {problem && (
          <Notice tone="caution" className="flex flex-wrap items-center justify-between gap-2">
            <span>{problem}</span>
            <Button
              size="sm"
              onClick={() => change((model) => setSegmentField(model, segment.id, 'departureDate', fields.departureDate.value ?? ''))}
            >
              The date is right
            </Button>
          </Notice>
        )}
        <div className="grid gap-x-5 gap-y-4 @2xl:grid-cols-2">
          {ENDS.map((end) => (
            <fieldset key={end.heading} className="min-w-0">
              <legend className="mb-1.5 text-sm font-semibold">{end.heading}</legend>
              <div className="grid grid-cols-2 gap-x-2 gap-y-3 @sm:grid-cols-[minmax(8.25rem,1.4fr)_minmax(5.75rem,1fr)_minmax(4rem,0.7fr)]">{end.fields.map(control)}</div>
            </fieldset>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 @sm:grid-cols-[minmax(0,1fr)_9rem]">{FLIGHT_FIELDS.map(control)}</div>
        {details.length > 0 && (
          <ul className="divide-y divide-line rounded-control border border-line bg-surface px-3">
            {details.map(([key, label, kind]) => (
              <li key={key} className="pb-2 pt-0.5"><FieldDetails named label={label} kind={kind} {...bind(key)} /></li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

function YearPicker({ model, change }: { model: ReviewModel; change: Change }) {
  const readWithoutYear = model.segments.some(({ fields }) =>
    [fields.departureDate, fields.arrivalDate].some((field) => field.partial && !hasYear(field.partial) && !field.edited));
  if (!model.needsYear && !readWithoutYear) return null;
  const start = Number(today().slice(0, 4));
  const years = [...new Set([start, start + 1, start + 2, model.yearHint ?? start])].sort();
  return (
    <Notice tone={model.needsYear ? 'caution' : 'info'}>
      <fieldset>
        <legend className="float-left mr-3 py-1 font-semibold">
          {model.needsYear ? 'The screenshots show no year. Which year is the first flight?' : 'Year of the first flight'}
        </legend>
        <div className="flex flex-wrap items-center gap-1.5">
          {years.map((year) => (
            <Button key={year} size="sm" tone={model.year === year ? 'primary' : 'secondary'} aria-pressed={model.year === year} onClick={() => change((current) => withYear(current, year))}>
              {year}
            </Button>
          ))}
          {model.year !== null && model.year === model.yearHint && <span>The weekdays shown match {model.yearHint}.</span>}
          {model.year !== null && model.yearHint === null && <span>No year was shown, so the next date on the calendar is used.</span>}
        </div>
      </fieldset>
    </Notice>
  );
}

export function ReviewFlights({ model, change }: { model: ReviewModel; change: Change }) {
  const add = (direction: Direction) => change((current) => addReviewSegment(current, direction, createId('review')));
  const multiCity = model.tripType.value === 'multi-city';
  const numbers = multiCity ? journeyNumbers(model) : [];
  const journeyOf = (index: number): Journey | null => (multiCity ? { number: numbers[index], previous: index > 0 ? numbers[index - 1] : null } : null);
  return (
    <Section id="review-flights" title="Flight Details" hint="All times are local to each airport.">
      <div className="space-y-4">
        <YearPicker model={model} change={change} />
        {model.sequenceNotes.length > 0 && (
          <Notice tone={model.orderConfirmed ? 'good' : 'caution'} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 basis-60">
              {model.sequenceNotes.map((note) => <p key={note}>{note}</p>)}
              {!model.orderConfirmed && <p>Use the arrows on each flight to change the order.</p>}
            </div>
            <Button size="sm" onClick={() => change((current) => ({ ...current, orderConfirmed: !current.orderConfirmed }))}>
              {model.orderConfirmed ? 'Check again' : 'The order is right'}
            </Button>
          </Notice>
        )}
        <div className="max-w-64">
          <ReviewFieldControl
            fieldId="review-trip-type"
            label="Trip type"
            field={model.tripType}
            kind={{ options: (Object.keys(TRIP_LABELS) as TripType[]).map((value) => ({ value, label: TRIP_LABELS[value] })) }}
            onValue={(value) => change((current) => ({
              ...current, tripType: { value, confidence: value ? 'high' : 'missing', edited: true, source: current.tripType.source },
            }))}
          />
        </div>
        {model.segments.length === 0 && <p className="text-muted">No flights were found on the screenshots. Add them here, or continue and add them on the form.</p>}
        {model.segments.length > 0 && (
          <ul className="space-y-3">
            {model.segments.map((segment, index) => (
              <FlightCard key={segment.id} segment={segment} index={index} last={index === model.segments.length - 1} change={change} journey={journeyOf(index)} />
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-2">
          {multiCity ? <Button size="sm" icon={Plus} onClick={() => add('departure')}>Add flight</Button> : (
            <>
              <Button size="sm" icon={Plus} onClick={() => add('departure')}>Add departure flight</Button>
              <Button size="sm" icon={Plus} onClick={() => add('return')}>Add return flight</Button>
            </>
          )}
        </div>
      </div>
    </Section>
  );
}
