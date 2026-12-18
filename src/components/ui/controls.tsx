/** Small shared controls. Every form in the app is built from these. */
import { Minus, Plus, type LucideIcon } from 'lucide-react';
import {
  useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
} from 'react';
import { parseAmount } from '../../lib/currencyFormatter';
import { formatTime12, parseTimeInput } from '../../lib/timeFormatter';

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

const BUTTON_STYLES = {
  primary: 'bg-brand-600 text-white hover:bg-brand-hover border-transparent',
  secondary: 'bg-surface text-ink border-line-strong hover:border-muted hover:bg-sunken',
  quiet: 'bg-transparent text-brand-700 border-transparent hover:bg-brand-50',
  danger: 'bg-danger-strong text-white border-transparent hover:bg-danger-hover',
} as const;

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: keyof typeof BUTTON_STYLES;
  size?: 'md' | 'sm';
  icon?: LucideIcon;
}

export function Button({ tone = 'secondary', size = 'md', icon: Icon, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control border font-medium transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' ? 'h-10 px-4 text-[15px]' : 'h-8 px-2.5 text-sm',
        BUTTON_STYLES[tone],
        className,
      )}
      {...rest}
    >
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon;
  label: string;
  danger?: boolean;
}

export function IconButton({ icon: Icon, label, danger, className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-35',
        danger ? 'hover:bg-danger-soft hover:text-danger' : 'hover:bg-brand-50 hover:text-brand-700',
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (ids: { id: string; describedBy?: string }) => ReactNode;
}

export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="mb-1 block text-[13px] font-medium text-muted">{label}</label>
      {children({ id, describedBy: hint || error ? noteId : undefined })}
      {(error || hint) && (
        <p id={noteId} className={cx('mt-1 text-[13px]', error ? 'text-danger' : 'text-muted')}>{error ?? hint}</p>
      )}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>;

export function TextInput({ value, onValue, className, ...rest }: InputProps & { value: string; onValue: (value: string) => void }) {
  return <input type="text" autoComplete="off" {...rest} className={cx('field', className)} value={value} onChange={(event) => onValue(event.target.value)} />;
}

interface ParsedProps<T> extends InputProps {
  value: T;
  empty: T;
  show: (value: T) => string;
  /** Returns undefined when the text is not a usable value yet. */
  parse: (text: string) => T | undefined;
  onValue: (value: T) => void;
  onProblem?: (invalid: boolean) => void;
}

/**
 * Keeps what the user types while it is being typed, reports every complete
 * value at once so the preview stays live, and tidies the text on leaving.
 */
function ParsedInput<T>({ value, empty, show, parse, onValue, onProblem, className, onFocus, onBlur, ...rest }: ParsedProps<T>) {
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const sent = useRef(value);
  useEffect(() => {
    // The value changed from outside, for example by opening a draft.
    if (value === sent.current) return;
    sent.current = value;
    setDraft(null);
    setInvalid(false);
  }, [value]);

  const send = (next: T) => {
    sent.current = next;
    if (next !== value) onValue(next);
  };
  const flag = (next: boolean) => {
    setInvalid(next);
    onProblem?.(next);
  };
  return (
    <input
      type="text"
      autoComplete="off"
      {...rest}
      aria-invalid={invalid || undefined}
      className={cx('field', className)}
      value={draft ?? show(value)}
      onFocus={(event) => {
        setDraft((current) => current ?? show(value));
        onFocus?.(event);
      }}
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        if (invalid) flag(false);
        send(text.trim() ? parse(text) ?? empty : empty);
      }}
      onBlur={(event) => {
        const broken = draft !== null && draft.trim() !== '' && parse(draft) === undefined;
        flag(broken);
        if (!broken) setDraft(null);
        onBlur?.(event);
      }}
    />
  );
}

export function TimeInput({ value, onValue, ...rest }: InputProps & {
  value: string; onValue: (value: string) => void; onProblem?: (invalid: boolean) => void;
}) {
  return (
    <ParsedInput
      {...rest}
      placeholder={rest.placeholder ?? '10:45 PM'}
      value={value}
      empty=""
      show={formatTime12}
      parse={(text) => parseTimeInput(text) ?? undefined}
      onValue={onValue}
      title="Type 10:45 PM, 1045p or 2245"
    />
  );
}

const wholeNumber = (text: string) => (/^\d{1,6}$/.test(text.trim()) ? Number(text) : undefined);
const plain = (value: number | null) => (value === null ? '' : String(value));

const decimalNumber = (text: string) => (/^\d{1,4}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : undefined);

export function NumberInput({ value, onValue, decimals, ...rest }: InputProps & {
  value: number | null; onValue: (value: number | null) => void; decimals?: boolean;
}) {
  return (
    <ParsedInput
      {...rest}
      inputMode={decimals ? 'decimal' : 'numeric'}
      value={value}
      empty={null}
      show={plain}
      parse={decimals ? decimalNumber : wholeNumber}
      onValue={onValue}
    />
  );
}

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function AmountInput({ value, onValue, ...rest }: InputProps & { value: number | null; onValue: (value: number | null) => void }) {
  return (
    <ParsedInput
      {...rest}
      inputMode="decimal"
      value={value}
      empty={null}
      show={(amount) => (amount === null ? '' : grouped.format(amount))}
      parse={(text) => parseAmount(text) ?? undefined}
      onValue={onValue}
    />
  );
}

export function Stepper({ id, label, value, onValue, max = 99 }: {
  id?: string; label: string; value: number; onValue: (value: number) => void; max?: number;
}) {
  return (
    <div className="flex h-10 items-center rounded-control border border-line-strong bg-surface focus-within:border-brand-600">
      <IconButton icon={Minus} label={`Remove one: ${label}`} disabled={value <= 0} onClick={() => onValue(value - 1)} className="ml-0.5" />
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={id ? undefined : label}
        className="h-full w-full min-w-8 rounded bg-transparent text-center text-[15px] tabular-nums focus:outline-none"
        value={String(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '');
          onValue(Math.min(max, Number(digits || 0)));
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') onValue(Math.min(max, value + 1));
          else if (event.key === 'ArrowDown') onValue(Math.max(0, value - 1));
          else return;
          event.preventDefault();
        }}
      />
      <IconButton icon={Plus} label={`Add one: ${label}`} disabled={value >= max} onClick={() => onValue(value + 1)} className="mr-0.5" />
    </div>
  );
}

export function Checkbox({ checked, onChange, children, className, disabled }: {
  checked: boolean; onChange: (checked: boolean) => void; children: ReactNode; className?: string; disabled?: boolean;
}) {
  return (
    <label className={cx('flex items-start gap-2.5 text-[15px]', disabled ? 'cursor-not-allowed text-muted' : 'cursor-pointer', className)}>
      <input
        type="checkbox"
        className="mt-1 size-4 shrink-0 accent-brand-600"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/** A row of choices where exactly one is on. */
export function Segmented<T extends string>({ label, value, options, onChange, className, stacked }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; className?: string;
  /** Two columns on narrow screens, for four or more options. */
  stacked?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className={cx('min-w-0', className)}>
      <legend className="sr-only">{label}</legend>
      <div className={cx('gap-1 rounded-[11px] border border-line bg-sunken p-1', stacked ? 'grid grid-cols-2 sm:flex' : 'flex')}>
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'flex min-h-8 flex-1 cursor-pointer items-center justify-center rounded-lg px-2.5 text-center text-sm font-medium transition-colors',
              'has-focus-visible:outline-2 has-focus-visible:outline-brand-600',
              option.value === value ? 'bg-brand-600 text-white' : 'text-muted hover:bg-brand-50 hover:text-brand-700',
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={option.value === value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Notice({ tone, children, className }: { tone: 'info' | 'caution' | 'danger' | 'good'; children: ReactNode; className?: string }) {
  const styles = {
    info: 'border-brand-200 bg-brand-50 text-brand-800',
    caution: 'border-caution-line bg-caution-soft text-caution',
    danger: 'border-danger-line bg-danger-soft text-danger',
    good: 'border-good-line bg-good-soft text-good',
  };
  return <div className={cx('rounded-control border px-3 py-2 text-sm', styles[tone], className)}>{children}</div>;
}

export function Section({ id, title, hint, action, children }: {
  id: string; title: string; hint?: string; action?: ReactNode; children: ReactNode;
}) {
  return (
    <section id={`section-${id}`} aria-labelledby={`title-${id}`} className="scroll-mt-20 rounded-card border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 id={`title-${id}`} className="text-[17px] font-semibold">{title}</h2>
          {hint && <p className="text-sm text-muted">{hint}</p>}
        </div>
        {action}
      </header>
      <div className="px-4 pb-5 pt-4 sm:px-5">{children}</div>
    </section>
  );
}
