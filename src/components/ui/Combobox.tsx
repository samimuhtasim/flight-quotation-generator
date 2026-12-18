import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';

export interface ComboOption {
  key: string;
  label: string;
  detail?: string;
}

interface ComboboxProps<T extends ComboOption> extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onValue: (text: string) => void;
  search: (query: string) => T[];
  onPick: (option: T) => void;
  /** Called with Enter when nothing in the list is highlighted. */
  onCommit?: (text: string) => void;
  listLabel: string;
}

/** Text box with suggestions. Whatever is typed is always accepted. */
export function Combobox<T extends ComboOption>({
  value, onValue, search, onPick, onCommit, listLabel, className = '', onKeyDown, onBlur, ...rest
}: ComboboxProps<T>) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  const options = open ? search(value) : [];
  const showing = open && options.length > 0;

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const pick = (option: T) => {
    onPick(option);
    close();
  };

  return (
    <div className="relative min-w-0">
      <input
        type="text"
        autoComplete="off"
        spellCheck={false}
        {...rest}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={showing ? listId : undefined}
        aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
        className={`field ${className}`}
        value={value}
        onFocus={(event) => {
          event.target.select();
          setOpen(true);
        }}
        onChange={(event) => {
          onValue(event.target.value);
          setOpen(true);
          setActive(event.target.value.trim() ? 0 : -1);
        }}
        onBlur={(event) => {
          close();
          onBlur?.(event);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!open) setOpen(true);
            else if (options.length > 0) {
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setActive((current) => (current + step + options.length) % options.length);
            }
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (showing && active >= 0) pick(options[active]);
            else {
              onCommit?.(value);
              close();
            }
          } else if (event.key === 'Escape' && showing) {
            // Close the list first. A second Escape can then close a dialog.
            event.preventDefault();
            event.stopPropagation();
            close();
          }
          onKeyDown?.(event);
        }}
      />
      {showing && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label={listLabel}
          className="absolute left-0 top-full z-30 mt-1 max-h-72 w-max min-w-full max-w-[min(22rem,85vw)] overflow-y-auto rounded-control border border-line-strong bg-surface py-1 shadow-lg shadow-ink/10"
        >
          {options.map((option, index) => (
            <li
              key={option.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={`cursor-pointer px-3 py-1.5 ${index === active ? 'bg-brand-50 text-brand-800' : ''}`}
              onPointerMove={() => setActive(index)}
              // Runs before the input loses focus, so the list is still open.
              onPointerDown={(event) => {
                event.preventDefault();
                pick(option);
              }}
            >
              <span className="block truncate font-medium">{option.label}</span>
              {option.detail && <span className="block truncate text-[13px] text-muted">{option.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
