import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './controls';

/** Built on the native dialog element, which keeps focus inside and closes on Escape. */
export function Dialog({ title, onClose, children, footer, size = 'md' }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  const width = { sm: 'max-w-xl', md: 'max-w-2xl', lg: 'max-w-5xl' }[size];
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`m-auto w-[calc(100vw-2rem)] ${width} max-h-[min(90dvh,60rem)] rounded-card bg-surface p-0 text-ink shadow-2xl shadow-ink/20 open:flex open:flex-col`}
      onCancel={(event) => {
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-3.5">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3.5">{footer}</footer>}
    </dialog>
  );
}

interface Choice {
  label: string;
  value: string;
  tone?: 'primary' | 'secondary' | 'danger';
}

interface Question {
  title: string;
  message: string;
  choices: Choice[];
}

type Ask = (question: Question) => Promise<string | null>;

const AskContext = createContext<Ask>(async () => null);

/** Asks the user to choose. Resolves to null when they cancel. */
export const useAsk = (): Ask => useContext(AskContext);

export function AskProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<(Question & { resolve: (value: string | null) => void }) | null>(null);
  const ask = useCallback<Ask>((question) => new Promise((resolve) => setPending({ ...question, resolve })), []);
  const answer = (value: string | null) => {
    pending?.resolve(value);
    setPending(null);
  };
  return (
    <AskContext.Provider value={ask}>
      {children}
      {pending && (
        <Dialog
          size="sm"
          title={pending.title}
          onClose={() => answer(null)}
          footer={(
            <>
              <Button onClick={() => answer(null)}>Cancel</Button>
              {pending.choices.map((choice) => (
                <Button key={choice.value} tone={choice.tone ?? 'primary'} onClick={() => answer(choice.value)}>{choice.label}</Button>
              ))}
            </>
          )}
        >
          <p>{pending.message}</p>
        </Dialog>
      )}
    </AskContext.Provider>
  );
}
