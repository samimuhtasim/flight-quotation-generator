import { BaggageForm } from './form/BaggageForm';
import { ConditionsForm, OutputOptionsForm } from './form/ConditionsForm';
import { FareCalculator } from './form/FareCalculator';
import { FlightSegmentEditor } from './form/FlightSegmentEditor';
import { PassengerForm } from './form/PassengerForm';
import { TripConfiguration } from './form/TripConfiguration';

/** The one form. Manual entry fills it by hand, a scan fills it after review. */
export function QuotationForm() {
  return (
    <form className="space-y-5" aria-label="Quotation details" onSubmit={(event) => event.preventDefault()}>
      <TripConfiguration />
      <FlightSegmentEditor />
      <PassengerForm />
      <BaggageForm />
      <FareCalculator />
      <ConditionsForm />
      <OutputOptionsForm />
    </form>
  );
}
