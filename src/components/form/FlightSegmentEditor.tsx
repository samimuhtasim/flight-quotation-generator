import { ArrowDownUp, ArrowLeftRight, Plus } from 'lucide-react';
import { isSegmentBlank } from '../../lib/quotationFactory';
import { continuesJourney, destinationLabel, originLabel } from '../../lib/routeBuilder';
import { useApp } from '../../state/AppState';
import { addSegment, mirrorReturn, sortSegments } from '../../state/quotationActions';
import type { Direction, FlightSegment } from '../../types/quotation';
import { Button, Section } from '../ui/controls';
import { FlightSegmentCard } from './FlightSegmentCard';

function cardTitle(segment: FlightSegment, index: number): string {
  const route = [originLabel(segment), destinationLabel(segment)];
  return route.every(Boolean) ? `Segment ${index + 1}: ${route.join(' to ')}` : `Segment ${index + 1}`;
}

function SegmentGroup({ heading, direction, segments, multiCity }: {
  heading: string; direction: Direction; segments: FlightSegment[]; multiCity?: boolean;
}) {
  const { quotation, update } = useApp();
  const canMirror = direction === 'return' && segments.every(isSegmentBlank)
    && quotation.segments.some((segment) => segment.direction === 'departure' && originLabel(segment) && destinationLabel(segment));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{heading}</h3>
        {canMirror && (
          <Button size="sm" tone="quiet" icon={ArrowLeftRight} onClick={() => update(mirrorReturn)}>Reverse the departure route</Button>
        )}
      </div>
      <ul className="space-y-3">
        {segments.map((segment, index) => (
          <FlightSegmentCard
            key={segment.id}
            segment={segment}
            title={cardTitle(segment, index)}
            isFirst={index === 0}
            isLast={index === segments.length - 1}
            journey={multiCity && index > 0
              ? { continues: continuesJourney(segments[index - 1], { ...segment, journeyStart: 'auto' }) }
              : undefined}
          />
        ))}
      </ul>
      <Button className={segments.length > 0 ? 'mt-3' : ''} icon={Plus} onClick={() => update(addSegment(direction))}>Add Flight Segment</Button>
    </div>
  );
}

export function FlightSegmentEditor() {
  const { quotation, update } = useApp();
  const { segments, tripType } = quotation;
  const of = (direction: Direction) => segments.filter((segment) => segment.direction === direction);

  const sorted = sortSegments(quotation).segments;
  const order = (list: FlightSegment[], direction: Direction) =>
    list.filter((segment) => tripType === 'multi-city' || segment.direction === direction).map((segment) => segment.id).join();
  const outOfOrder = (['departure', 'return'] as const).some((direction) => order(sorted, direction) !== order(segments, direction));

  return (
    <Section
      id="flights"
      title="Flights"
      hint="Enter each airport's own local time."
      action={outOfOrder && (
        <Button size="sm" icon={ArrowDownUp} onClick={() => update(sortSegments)}>Sort by date</Button>
      )}
    >
      <div className="space-y-6">
        {tripType === 'multi-city' ? (
          <SegmentGroup heading="Flights in order" direction="departure" segments={segments} multiCity />
        ) : (
          <>
            <SegmentGroup heading="Departure Flight" direction="departure" segments={of('departure')} />
            {tripType !== 'one-way' && <SegmentGroup heading="Return Flight" direction="return" segments={of('return')} />}
          </>
        )}
      </div>
    </Section>
  );
}
